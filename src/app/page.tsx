'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Briefcase, Building2, MapPin, Clock, ExternalLink, RefreshCw, Bot } from 'lucide-react';

type Job = {
  id: string;
  title: string;
  company: string;
  location: string;
  link: string;
  source: 'linkedin' | 'naukri';
  posted_at: string;
  scraped_at: string;
  is_entry_level: boolean;
};

export default function Home() {
  const [entryLevelOnly, setEntryLevelOnly] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchJobs();
  }, [entryLevelOnly]);

  const fetchJobs = async () => {
    setLoading(true);
    let query = supabase
      .from('jobs')
      .select('*')
      .eq('source', 'linkedin')
      .order('scraped_at', { ascending: false });
      
    if (entryLevelOnly) {
      query = query.eq('is_entry_level', true);
    }
      
    const { data, error } = await query;
      
    if (error) {
      console.error('Error fetching jobs:', error);
    } else {
      setJobs(data || []);
    }
    setLoading(false);
  };

  const getTimeAgo = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);
    
    if (diffInSeconds < 60) return `${diffInSeconds}s ago`;
    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
    const diffInHours = Math.floor(diffInMinutes / 60);
    return `${diffInHours}h ago`;
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-8 font-sans selection:bg-indigo-500/30">
      <div className="max-w-5xl mx-auto space-y-8">
        
        {/* Header Section */}
        <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-4xl font-bold bg-gradient-to-r from-indigo-400 to-cyan-400 bg-clip-text text-transparent">
              Job Radar
            </h1>
            <p className="text-slate-400 mt-2">Live scraping India's top tech jobs &lt; 2h old.</p>
          </div>
          
          <button 
            onClick={fetchJobs}
            disabled={loading}
            className="flex items-center gap-2 bg-slate-900 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800 transition-all px-4 py-2 rounded-xl text-sm font-medium"
          >
            <RefreshCw size={16} className={`${loading ? 'animate-spin text-indigo-400' : 'text-slate-400'}`} />
            Refresh
          </button>
        </header>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          {/* AI Toggle */}
          <button
            onClick={() => setEntryLevelOnly(!entryLevelOnly)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-300 border ${
              entryLevelOnly
                ? 'bg-amber-500/10 text-amber-400 border-amber-500/50 shadow-lg shadow-amber-900/20'
                : 'bg-slate-900/50 text-slate-400 border-slate-800/50 hover:bg-slate-800'
            }`}
          >
            <Bot size={16} className={entryLevelOnly ? 'text-amber-400' : 'text-slate-500'} />
            AI Checked: Entry-Level Only
          </button>
        </div>

        {/* Job List */}
        <div className="space-y-4">
          {loading ? (
            <div className="flex justify-center items-center py-20">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500"></div>
            </div>
          ) : jobs.length === 0 ? (
            <div className="text-center py-20 bg-slate-900/30 rounded-3xl border border-slate-800/50 border-dashed">
              <Briefcase className="mx-auto h-12 w-12 text-slate-700 mb-4" />
              <h3 className="text-lg font-medium text-slate-300">No jobs found</h3>
              <p className="text-slate-500 mt-1">We couldn't find any recent jobs matching your criteria.</p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {jobs.map((job) => (
                <a 
                  key={job.id} 
                  href={job.link} 
                  target="_blank" 
                  rel="noreferrer"
                  className="group block bg-slate-900/50 border border-slate-800 hover:border-indigo-500/50 p-6 rounded-3xl transition-all duration-300 hover:shadow-2xl hover:shadow-indigo-500/10 hover:-translate-y-1"
                >
                  <div className="flex justify-between items-start mb-4">
                    <h2 className="text-xl font-bold text-slate-100 group-hover:text-indigo-400 transition-colors line-clamp-2 pr-4">
                      {job.title}
                    </h2>
                    <ExternalLink size={20} className="text-slate-600 group-hover:text-indigo-400 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                  
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-3 text-slate-400 text-sm">
                      <Building2 size={16} className="text-slate-500" />
                      <span className="font-medium text-slate-300">{job.company}</span>
                    </div>
                    <div className="flex items-center gap-3 text-slate-400 text-sm">
                      <MapPin size={16} className="text-slate-500" />
                      <span>{job.location}</span>
                    </div>
                    
                    <div className="flex items-center gap-3 text-sm pt-4 border-t border-slate-800/50 mt-4 flex-wrap">
                      <div className="flex items-center gap-1.5 text-indigo-400/80 bg-indigo-500/10 px-2.5 py-1 rounded-full text-xs font-medium">
                        <Clock size={12} />
                        Scraped {getTimeAgo(job.scraped_at)}
                      </div>
                      
                      {job.is_entry_level && (
                        <div className="flex items-center gap-1.5 text-amber-400/80 bg-amber-500/10 px-2.5 py-1 rounded-full text-xs font-medium border border-amber-500/20">
                          <Bot size={12} />
                          AI Verified Entry-Level
                        </div>
                      )}
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
