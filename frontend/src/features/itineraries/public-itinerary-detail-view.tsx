'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../../components/auth/auth-provider';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { cloneItinerary, getPublicItinerary } from '../../lib/api/itineraries';
import type { PublicItineraryDetail } from '../../types/itineraries';

export function PublicItineraryDetailView({ id }: { id: string }) {
  const router=useRouter(); const {user}=useAuth(); const [itinerary,setItinerary]=useState<PublicItineraryDetail|null>(null); const [loading,setLoading]=useState(true); const [error,setError]=useState(''); const [cloning,setCloning]=useState(false); const [cloneError,setCloneError]=useState('');
  useEffect(()=>{let active=true;getPublicItinerary(id).then((result)=>{if(active)setItinerary(result);}).catch((cause)=>{if(active){const message=(cause as {message?:string|string[]})?.message;setError(Array.isArray(message)?message.join(' '):message||'This public itinerary could not be found.');}}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[id]);
  async function clone(){if(!user){router.push('/login');return;}setCloning(true);setCloneError('');try{const result=await cloneItinerary(id);router.push(`/itineraries/${encodeURIComponent(result._id)}`);}catch(cause){const message=(cause as {message?:string|string[]})?.message;setCloneError(Array.isArray(message)?message.join(' '):message||'This itinerary could not be cloned.');}finally{setCloning(false);}}
  if(loading)return <Container className="flex min-h-80 items-center justify-center py-12"><Spinner label="Loading public itinerary…" /></Container>;
  if(!itinerary)return <main className="py-10"><Container><FeedbackMessage tone="error" title="Public itinerary unavailable">{error||'This itinerary may have been made private or removed.'}</FeedbackMessage><Link href="/itineraries/explore" className="mt-5 inline-flex min-h-11 items-center underline">Back to explore</Link></Container></main>;
  return <main className="py-10"><Container><PageHeader title={itinerary.title} description={`${itinerary.countries.map((country)=>country.name).join(', ')} · ${itinerary.numberOfDays} ${itinerary.numberOfDays===1?'day':'days'} · shared by ${itinerary.author.name}`} actions={<><Link href="/itineraries/explore" className="inline-flex min-h-10 items-center rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-zinc-700">Explore trips</Link><Button onClick={()=>void clone()} isLoading={cloning}>{user?'Clone to my itineraries':'Log in to clone'}</Button></>} />
    {cloneError&&<div className="mb-5"><FeedbackMessage tone="error" title="Clone not completed">{cloneError}</FeedbackMessage></div>}
    <FeedbackMessage tone="info" title="Public read-only itinerary">This is a snapshot for viewing. Cloning creates a separate private copy; it does not grant edit access to this itinerary.</FeedbackMessage>
    <div className="mt-6 grid gap-5 lg:grid-cols-[2fr_1fr]"><section aria-label="Public itinerary days" className="space-y-4">{itinerary.days.map((day)=><Card key={day._id}><h2 className="text-lg font-semibold">Day {day.dayNumber}: {day.city.name}</h2><p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{new Date(`${day.date}T12:00:00`).toLocaleDateString()}</p>{day.notes&&<p className="mt-3 text-sm">{day.notes}</p>}{day.activities.length>0&&<ul className="mt-4 space-y-3">{day.activities.map((activity)=><li key={activity._id} className="border-t border-zinc-200 pt-3 dark:border-zinc-700"><h3 className="font-medium">{activity.name}</h3>{activity.description&&<p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{activity.description}</p>}{activity.time&&<p className="mt-1 text-xs">{activity.time}</p>}</li>)}</ul>}{itinerary.budget.days.find((summary)=>summary.dayId===day._id)?.byCurrency.length ? <div className="mt-4 border-t border-zinc-200 pt-3 dark:border-zinc-700"><h3 className="text-sm font-medium">Day budget totals</h3>{itinerary.budget.days.find((summary)=>summary.dayId===day._id)?.byCurrency.map((item)=><p key={item.currency} className="mt-1 flex justify-between gap-3 text-sm"><span>{item.currency}</span><span>{item.total}</span></p>)}</div>:null}</Card>)}</section>
      <aside><Card title="Shared budget" subtitle="Original amounts are grouped by currency. No visitor-specific conversion is applied.">{itinerary.budget.byCurrency.length===0?<p className="text-sm text-zinc-600 dark:text-zinc-300">No priced items shared.</p>:<ul className="space-y-3">{itinerary.budget.byCurrency.map((item)=><li key={item.currency} className="flex justify-between gap-3 text-sm"><span>{item.currency}</span><strong>{item.total}</strong></li>)}</ul>}{itinerary.budget.status==='incomplete'&&<p className="mt-3 text-sm text-amber-800 dark:text-amber-300">Some costs are unresolved.</p>}</Card></aside>
    </div>
  </Container></main>;
}
