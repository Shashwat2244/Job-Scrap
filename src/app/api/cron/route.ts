import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  try {
    // 1. Verify the request is coming from Vercel Cron
    // Vercel automatically sends the CRON_SECRET in the Authorization header
    const authHeader = request.headers.get('authorization');
    
    // In local development, process.env.CRON_SECRET might not be set. 
    // It's securely injected by Vercel in production.
    if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 2. Prepare the GitHub API request to trigger the workflow
    const GITHUB_PAT = process.env.GITHUB_PAT;
    if (!GITHUB_PAT) {
      return NextResponse.json({ error: 'GITHUB_PAT environment variable is not set' }, { status: 500 });
    }

    // Replace with your actual GitHub username and repository name
    const owner = 'Shashwat2244';
    const repo = 'Job-Scrap';
    const workflowId = 'scrape.yml'; 

    const githubApiUrl = `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflowId}/dispatches`;

    // 3. Fire the request to GitHub Actions
    const response = await fetch(githubApiUrl, {
      method: 'POST',
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${GITHUB_PAT}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ref: 'main', // The branch to run the workflow on
      }),
    });

    // 4. Handle GitHub's response
    if (response.ok) {
      return NextResponse.json({ success: true, message: 'GitHub Action triggered successfully via Vercel Cron!' });
    } else {
      const errorText = await response.text();
      console.error('GitHub API Error:', errorText);
      return NextResponse.json(
        { error: 'Failed to trigger GitHub Action', details: errorText },
        { status: response.status }
      );
    }
  } catch (error: any) {
    console.error('Unexpected error in cron route:', error);
    return NextResponse.json({ error: 'Internal Server Error', details: error.message }, { status: 500 });
  }
}
