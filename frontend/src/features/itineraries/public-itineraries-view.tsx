'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { TextField } from '../../components/ui/text-field';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { listAirports } from '../../lib/api/flights';
import { searchPublicItineraries } from '../../lib/api/itineraries';
import type { Airport } from '../../types/flights';
import type { Itinerary } from '../../types/itineraries';

export function PublicItinerariesView() {
  const [keywordInput,setKeywordInput]=useState(''); const [keyword,setKeyword]=useState('');
  const [country,setCountry]=useState(''); const [cityId,setCityId]=useState('');
  const [minDuration,setMinDuration]=useState(''); const [maxDuration,setMaxDuration]=useState('');
  const [page,setPage]=useState(1); const [items,setItems]=useState<Itinerary[]>([]); const [total,setTotal]=useState(0); const [totalPages,setTotalPages]=useState(0);
  const [airports,setAirports]=useState<Airport[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState(''); const [retry,setRetry]=useState(0);
  const countries=useMemo(()=>[...new Map(airports.map((item)=>[item.country.code,item.country])).values()].sort((a,b)=>a.name.localeCompare(b.name)),[airports]);
  const cities=useMemo(()=>[...new Map(airports.filter((item)=>!country||item.country_code===country).map((item)=>[item.city_id,item.city])).values()].sort((a,b)=>a.name.localeCompare(b.name)),[airports,country]);

  useEffect(()=>{let active=true;listAirports().then((result)=>{if(active)setAirports(result);}).catch(()=>{});return()=>{active=false;};},[]);
  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading represents this search request.
    setLoading(true);
    searchPublicItineraries({
      page, limit: 10, keyword: keyword || undefined, country: country || undefined,
      cityId: cityId || undefined,
      minDuration: minDuration === '' ? undefined : Number(minDuration),
      maxDuration: maxDuration === '' ? undefined : Number(maxDuration),
    }).then((result) => {
      if (!active) return;
      setItems(result.items); setTotal(result.total); setTotalPages(result.totalPages); setError('');
    }).catch((cause) => {
      if (!active) return;
      const message = (cause as { message?: string | string[] })?.message;
      setError(Array.isArray(message) ? message.join(' ') : message || 'Public itineraries could not be loaded.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, keyword, country, cityId, minDuration, maxDuration, retry]);

  function submit(event:FormEvent){event.preventDefault();setPage(1);setKeyword(keywordInput.trim());}
  function clear(){setKeywordInput('');setKeyword('');setCountry('');setCityId('');setMinDuration('');setMaxDuration('');setPage(1);}
  return <div className="py-10"><Container><PageHeader title="Explore itineraries" description="Find public trip plans shared by the WAYORA community. Private itineraries do not appear here." actions={<Link href="/itineraries"><Button variant="outline">My itineraries</Button></Link>} />
    <Card className="mb-6"><form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <TextField id="public-itinerary-search" label="Search public trips" value={keywordInput} onChange={(event)=>setKeywordInput(event.target.value)} maxLength={100} />
      <label className="block text-sm font-medium" htmlFor="public-country-filter">Country<select id="public-country-filter" className="mt-1 block min-h-11 w-full rounded-lg border border-zinc-300 bg-surface px-3 dark:border-zinc-700 dark:bg-zinc-950" value={country} onChange={(event)=>{setCountry(event.target.value);setCityId('');setPage(1);}}><option value="">All countries</option>{countries.map((item)=><option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
      <label className="block text-sm font-medium" htmlFor="public-city-filter">City<select id="public-city-filter" className="mt-1 block min-h-11 w-full rounded-lg border border-zinc-300 bg-surface px-3 dark:border-zinc-700 dark:bg-zinc-950" value={cityId} onChange={(event)=>{setCityId(event.target.value);setPage(1);}}><option value="">All cities</option>{cities.map((item)=><option key={item.city_id} value={item.city_id}>{item.name}</option>)}</select></label>
      <TextField id="public-min-days" label="Minimum days" type="number" min="0" max="60" value={minDuration} onChange={(event)=>{setMinDuration(event.target.value);setPage(1);}} />
      <TextField id="public-max-days" label="Maximum days" type="number" min="0" max="60" value={maxDuration} onChange={(event)=>{setMaxDuration(event.target.value);setPage(1);}} />
      <div className="flex items-end gap-2"><Button type="submit">Search</Button><Button type="button" variant="outline" onClick={clear}>Clear</Button></div>
    </form></Card>
    {loading?<div role="status" className="flex justify-center py-16"><Spinner label="Searching public itineraries…" /></div>:error?<FeedbackMessage tone="error" title="Search unavailable" action={<Button variant="outline" onClick={()=>setRetry((value)=>value+1)}>Retry</Button>}>{error}</FeedbackMessage>:items.length===0?<EmptyState title="No public trips found" description="Try another keyword or broaden your filters." actionText="Clear filters" onAction={clear}/>:<>
      <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-300" aria-live="polite">{total} public {total===1?'itinerary':'itineraries'}</p>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map((item)=><li key={item._id}><Card className="h-full"><div className="flex h-full flex-col"><h2 className="text-lg font-semibold">{item.title}</h2><p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">{item.countries.map((value)=>value.name).join(', ')}</p><p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{item.numberOfDays} {item.numberOfDays===1?'day':'days'} · {new Date(item.startDate).toLocaleDateString()}</p>{item.author&&<p className="mt-3 text-sm">Shared by {item.author.name}</p>}<Link className="mt-auto inline-flex min-h-11 items-center pt-4 font-medium text-blue-700 underline-offset-4 hover:underline dark:text-blue-300" href={`/itineraries/explore/${encodeURIComponent(item._id)}`}>View public itinerary<span className="sr-only">: {item.title}</span></Link></div></Card></li>)}</ul>
      <nav aria-label="Public itinerary pages" className="mt-8 flex items-center justify-between"><Button variant="outline" disabled={page<=1} onClick={()=>setPage((value)=>value-1)}>Previous</Button><span aria-live="polite" className="text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page>=totalPages} onClick={()=>setPage((value)=>value+1)}>Next</Button></nav>
    </>}
  </Container></div>;
}
