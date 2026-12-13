'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../../components/auth/auth-provider';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Skeleton } from '../../components/ui/skeleton';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { cloneItinerary, getPublicItinerary } from '../../lib/api/itineraries';
import type { PublicItineraryDetail } from '../../types/itineraries';
import { ReportableContentAction } from '../reports/reportable-content-action';
import { ItineraryCityGroups } from './itinerary-city-groups';
import { FavouriteToggle } from '../favourites/favourite-toggle';

export function PublicItineraryDetailView({ id }: { id: string }) {
  const router=useRouter(); const {user}=useAuth(); const [itinerary,setItinerary]=useState<PublicItineraryDetail|null>(null); const [loading,setLoading]=useState(true); const [error,setError]=useState(''); const [cloning,setCloning]=useState(false); const [cloneError,setCloneError]=useState(''); const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- retry must replace the current content with the loading state.
    setLoading(true);
    getPublicItinerary(id).then((result)=>{if(active)setItinerary(result);}).catch((cause)=>{if(active){const status=(cause as {statusCode?:number})?.statusCode;setError(status===401?'Sign in to view this public trip.':status===403||status===404?'This trip may have been made private or removed.':'The public trip could not be loaded. Check your connection and try again.');}}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[id,retry]);
  async function clone(){if(!user){router.push('/login');return;}setCloning(true);setCloneError('');try{const result=await cloneItinerary(id);router.push(`/itineraries/${encodeURIComponent(result._id)}`);}catch(cause){const status=(cause as {statusCode?:number})?.statusCode;setCloneError(status===401?'Sign in again to clone this trip.':status===403?'Your account cannot clone this trip.':status===404?'This shared trip is no longer available.':'The trip could not be copied. Your current page is unchanged; try again.');}finally{setCloning(false);}}
  if(loading)return <Container className="space-y-6 py-8" role="status" aria-label="Loading public itinerary"><span className="sr-only">Loading public itinerary…</span><div><Skeleton className="h-9 w-72" /><Skeleton className="mt-3 h-4 w-80 max-w-full" /></div><div className="grid gap-5 lg:grid-cols-[2fr_1fr]"><div className="space-y-4">{[0,1,2].map((item)=><Card key={item}><Skeleton className="h-6 w-48" /><Skeleton className="mt-4 h-4 w-32" /><Skeleton className="mt-6 h-24 w-full" /></Card>)}</div><Card><Skeleton className="h-6 w-40" /><Skeleton className="mt-5 h-4 w-full" /><Skeleton className="mt-3 h-4 w-2/3" /></Card></div></Container>;
  if(!itinerary)return <div className="py-10"><Container><FeedbackMessage tone="error" title="Public itinerary unavailable" action={<Button variant="outline" onClick={()=>{setLoading(true);setRetry((value)=>value+1);}}>Try again</Button>}>{error||'This trip could not be loaded. It may have been made private or removed.'}</FeedbackMessage><Link href="/itineraries/explore" className="mt-5 inline-flex min-h-11 items-center underline">Back to explore</Link></Container></div>;
  return <div className="py-10"><Container><PageHeader title={itinerary.title} description={`${itinerary.countries.map((country)=>country.name).join(', ')} · ${itinerary.numberOfDays} ${itinerary.numberOfDays===1?'day':'days'} · shared by ${itinerary.author.name}`} actions={<><Link href="/itineraries/explore" className="inline-flex min-h-10 items-center rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium dark:border-zinc-700">Explore trips</Link><Button onClick={()=>void clone()} isLoading={cloning}>{user?'Clone to my itineraries':'Log in to clone'}</Button></>} />
    {cloneError&&<div className="mb-5"><FeedbackMessage tone="error" title="Clone not completed">{cloneError}</FeedbackMessage></div>}
    <div role="note" className="mb-3 rounded-lg border border-line bg-surface-muted px-3 py-2 text-sm leading-5 text-muted">
      <span className="font-semibold text-foreground">Public read-only itinerary.</span>{' '}
      This is a snapshot. Cloning creates a private copy; it does not grant edit access here.
    </div>
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]"><section aria-label="Public itinerary days" className="space-y-4"><ItineraryCityGroups groups={itinerary.cityGroups} />{itinerary.days.map((day)=><Card key={day._id}><h2 className="text-lg font-semibold">Day {day.dayNumber}: {day.city.name}</h2><p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{new Date(`${day.date}T12:00:00`).toLocaleDateString()}</p>{day.notes&&<p className="mt-3 text-sm">{day.notes}</p>}{day.activities.length>0&&<ul className="mt-4 space-y-3">{day.activities.map((activity)=><li key={activity._id} className="border-t border-zinc-200 pt-3 dark:border-zinc-700"><h3 className="font-medium">{activity.name}</h3>{activity.description&&<p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{activity.description}</p>}{activity.time&&<p className="mt-1 text-xs">{activity.time}</p>}</li>)}</ul>}{itinerary.budget.days.find((summary)=>summary.dayId===day._id)?.byCurrency.length ? <div className="mt-4 border-t border-zinc-200 pt-3 dark:border-zinc-700"><h3 className="text-sm font-medium">Day budget totals</h3>{itinerary.budget.days.find((summary)=>summary.dayId===day._id)?.byCurrency.map((item)=><p key={item.currency} className="mt-1 flex justify-between gap-3 text-sm"><span>{item.currency}</span><span>{item.total}</span></p>)}</div>:null}</Card>)}</section>
      <aside className="space-y-3"><Card title="Shared budget" subtitle="Original amounts are grouped by currency. No visitor-specific conversion is applied.">{itinerary.budget.byCurrency.length===0?<p className="text-sm text-zinc-600 dark:text-zinc-300">No priced items shared.</p>:<ul className="space-y-3">{itinerary.budget.byCurrency.map((item)=><li key={item.currency} className="flex justify-between gap-3 text-sm"><span>{item.currency}</span><strong>{item.total}</strong></li>)}</ul>}{itinerary.budget.status==='incomplete'&&<p className="mt-3 text-sm text-amber-800 dark:text-amber-300">Some costs are unresolved.</p>}</Card><div className="flex flex-wrap items-center gap-2"><FavouriteToggle type="itinerary" itemId={itinerary._id} itemName="this itinerary" /><ReportableContentAction contentType="itinerary" contentId={itinerary._id} returnPath={`/itineraries/explore/${encodeURIComponent(itinerary._id)}`} /></div></aside>
    </div>
  </Container></div>;
}
