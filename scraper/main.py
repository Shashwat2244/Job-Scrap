import os
import re
import json
from datetime import datetime, timezone, timedelta
from supabase import create_client, Client
from dotenv import load_dotenv
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError
import playwright_stealth
try:
    from playwright_stealth import stealth_sync
except ImportError:
    # Fallback for some versions of the library
    stealth_sync = getattr(playwright_stealth, 'stealth', None)
    if stealth_sync is None:
        from playwright_stealth.stealth import stealth_sync
from bs4 import BeautifulSoup
from google import genai

load_dotenv()

# Supabase setup
SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_SERVICE_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise ValueError("Missing Supabase credentials in .env")

supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

# Gemini setup
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
gemini_client = genai.Client() if GEMINI_API_KEY else None

# Keywords to search
KEYWORDS = [
    "Associate Software Engineer", "Software Engineer 1", "Software Engineer I",
    "Software Engineer", "Associate Software Development Engineer", "Data Analyst",
    "Data Engineer", "Data Analyst 1", "Data Analyst I", "Data Engineer 1",
    "Data Engineer I", "Data Scientist I", "Data Scientist 1", "Junior Data Analyst",
    "Junior Data Engineer", "Associate Data Engineer", "Associate Data Analyst",
    "Software Development Engineer 1", "Software Development Engineer I",
    "SDE 1", "SDE I"
]
LOCATION = "India"

def parse_time_ago(time_text: str) -> bool:
    """Returns True if the time string implies <= 2 hours ago using strict matching."""
    time_text = time_text.lower().strip()
    
    if "second" in time_text or "minute" in time_text or "just now" in time_text:
        return True
        
    hour_match = re.search(r'^(\d+)\s*hour', time_text)
    if hour_match:
        hours = int(hour_match.group(1))
        if hours <= 2:
            return True
            
    return False

def batch_analyze_jobs(jobs: list) -> list:
    """Uses Gemini to evaluate all job descriptions in a single batch API call."""
    if not gemini_client or not jobs:
        return jobs
        
    # Filter jobs that successfully fetched a description
    jobs_to_eval = [j for j in jobs if j.get('description')]
    if not jobs_to_eval:
        return jobs
        
    print(f"Batch analyzing {len(jobs_to_eval)} job descriptions with Gemini...")
    
    # Construct the batch prompt
    prompt = "You are an AI assistant tasked with evaluating job descriptions to find Entry Level positions. For each job, determine if it is entry level based on two criteria: 1) The experience required must be less than 3 years (if there is a range, the lower limit must be < 3), OR 2) The description explicitly contains keywords like 'associate', 'junior', or 'entry level'. If a job meets either of these conditions, mark it as true. Respond with a JSON array of boolean values in the EXACT same order as the jobs provided, where true means it is entry level, and false means it is not.\n\n"
    
    for idx, job in enumerate(jobs_to_eval):
        # Truncate to 1500 chars to save tokens (we usually only need the first part for exp requirements)
        desc_preview = job['description'][:1500] 
        prompt += f"Job {idx}:\n{desc_preview}\n\n"
        
    try:
        response = gemini_client.models.generate_content(
            model='gemini-flash-lite-latest',
            contents=prompt,
            config={'response_mime_type': 'application/json'} # Enforce JSON response
        )
        
        # Parse the JSON response array (e.g. [true, false, true...])
        results = json.loads(response.text)
        
        # Map back to jobs
        for i, res in enumerate(results):
            if i < len(jobs_to_eval):
                jobs_to_eval[i]['is_entry_level'] = bool(res)
                
    except Exception as e:
        print(f"Gemini API error during batch process: {e}")
        # Default all to false on failure
        for job in jobs_to_eval:
            job['is_entry_level'] = False
            
    # Remove the description field before saving to Supabase (save space)
    for job in jobs:
        if 'description' in job:
            del job['description']
            
    return jobs

def scrape_linkedin():
    print("Scraping LinkedIn...")
    jobs = []
    
    # Split keywords into chunks of 7 to avoid overwhelming the LinkedIn search URL length
    chunk_size = 7
    keyword_chunks = [KEYWORDS[i:i + chunk_size] for i in range(0, len(KEYWORDS), chunk_size)]
    
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
        
        for chunk in keyword_chunks:
            search_query = " OR ".join([f'"{k}"' for k in chunk])
            import urllib.parse
            search_url = f"https://www.linkedin.com/jobs/search/?keywords={urllib.parse.quote(search_query)}&location=India&f_TPR=r86400&sortBy=DD"
            
            page = context.new_page()
            stealth_sync(page)
            
            try:
                page.goto(search_url, timeout=30000)
                for _ in range(3):
                    page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                    page.wait_for_timeout(1000)
                    
                html = page.content()
                soup = BeautifulSoup(html, 'html.parser')
                job_cards = soup.find_all('div', class_='base-card')
                
                for card in job_cards:
                    title_elem = card.find('h3', class_='base-search-card__title')
                    company_elem = card.find('h4', class_='base-search-card__subtitle')
                    location_elem = card.find('span', class_='job-search-card__location')
                    time_elem = card.find('time')
                    link_elem = card.find('a', class_='base-card__full-link')
                    
                    if title_elem and company_elem and location_elem and time_elem and link_elem:
                        title_text = title_elem.text.strip()
                        
                        # Strict Relevance Filter: Ensure the title actually contains one of our keywords
                        title_lower = title_text.lower()
                        if not any(k.lower() in title_lower for k in chunk):
                            continue
                            
                        time_posted = time_elem.text.strip()
                        if parse_time_ago(time_posted):
                            link = link_elem['href'].split('?')[0]
                            
                            # Avoid duplicates across chunks
                            if any(j['link'] == link for j in jobs):
                                continue
                                
                            # Fetch Description
                            description = ""
                            try:
                                desc_page = context.new_page()
                                stealth_sync(desc_page)
                                desc_page.goto(link, timeout=10000)
                                description = desc_page.locator("body").inner_text()
                                desc_page.close()
                            except Exception:
                                pass
                            
                            jobs.append({
                                'title': title_elem.text.strip(),
                                'company': company_elem.text.strip(),
                                'location': location_elem.text.strip(),
                                'link': link,
                                'source': 'linkedin',
                                'is_entry_level': False, # Default, will be updated by batch process
                                'description': description
                            })
            except Exception as e:
                print(f"Error scraping LinkedIn chunk: {e}")
            finally:
                page.close()
                
        browser.close()
    return jobs

def save_jobs_to_supabase(jobs):
    if not jobs:
        print("No new jobs found.")
        return
        
    print(f"Found {len(jobs)} jobs. Saving to Supabase...")
    for job in jobs:
        try:
            supabase.table("jobs").insert(job).execute()
        except Exception:
            pass # Ignore unique constraint duplicates
    print("Finished saving.")

def clean_old_jobs():
    print("Cleaning up jobs older than 12 hours...")
    twelve_hours_ago = (datetime.now(timezone.utc) - timedelta(hours=12)).isoformat()
    try:
        supabase.table("jobs").delete().lt("scraped_at", twelve_hours_ago).execute()
    except Exception as e:
        print(f"Error during cleanup: {e}")

def main():
    print(f"--- Starting scraping run at {datetime.now(timezone.utc).isoformat()} ---")
    linkedin_jobs = scrape_linkedin()
    
    # Process all jobs in one batch
    processed_jobs = batch_analyze_jobs(linkedin_jobs)
    
    save_jobs_to_supabase(processed_jobs)
    clean_old_jobs()
    print("--- Run complete ---")

if __name__ == "__main__":
    main()
