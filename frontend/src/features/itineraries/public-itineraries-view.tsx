'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { EmptyState } from '../../components/ui/empty-state';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { Spinner } from '../../components/ui/spinner';
import { TextField } from '../../components/ui/text-field';
import { Container } from '../../components/layout/container';
import { PageHeader } from '../../components/layout/page-header';
import { getReferenceCatalog } from '../../lib/api/reference-data';
import { searchPublicItineraries } from '../../lib/api/itineraries';
import { CityPicker, CountryPicker } from '../../components/ui/reference-pickers';
import type { ReferenceCatalog } from '../../types/reference-data';
import type { Itinerary } from '../../types/itineraries';
import { apiFieldErrors } from '../../lib/api/field-errors';

export function PublicItinerariesView() {
  const [keywordInput,setKeywordInput]=useState(''); const [keyword,setKeyword]=useState('');
  const [country,setCountry]=useState(''); const [cityId,setCityId]=useState('');
  const [minDuration,setMinDuration]=useState(''); const [maxDuration,setMaxDuration]=useState('');
  const [page,setPage]=useState(1); const [items,setItems]=useState<Itinerary[]>([]); const [total,setTotal]=useState(0); const [totalPages,setTotalPages]=useState(0);
  const [catalog,setCatalog]=useState<ReferenceCatalog>(); const [loading,setLoading]=useState(true); const [error,setError]=useState(''); const [retry,setRetry]=useState(0);
  const [fieldErrors,setFieldErrors]=useState<Record<string,string>>({});

  useEffect(()=>{let active=true;getReferenceCatalog().then((result)=>{if(active)setCatalog(result);}).catch(()=>{if(active)setError('Destination options could not be loaded.');});return()=>{active=false;};},[]);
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
      const fields=apiFieldErrors(cause); const known=Object.fromEntries(Object.entries(fields).filter(([field])=>['keyword','country','cityId','minDuration','maxDuration'].includes(field)));
      const message = (cause as { message?: string | string[] })?.message;
      setFieldErrors(known);
      setError(Object.keys(known).length ? 'Review the highlighted search fields.' : Array.isArray(message) ? message.join(' ') : message || 'Public itineraries could not be loaded.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, keyword, country, cityId, minDuration, maxDuration, retry]);

  function submit(event:FormEvent){event.preventDefault();setFieldErrors({});setPage(1);setKeyword(keywordInput.trim());}
  function clear(){setFieldErrors({});setKeywordInput('');setKeyword('');setCountry('');setCityId('');setMinDuration('');setMaxDuration('');setPage(1);}
  return <div className="py-10"><Container><PageHeader title="Explore itineraries" description="Find public trip plans shared by the WAYORA community. Private itineraries do not appear here." actions={<Link href="/itineraries"><Button variant="outline">My itineraries</Button></Link>} />
    <Card className="mb-6"><form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <TextField id="public-itinerary-search" label="Search public trips" value={keywordInput} onChange={(event)=>{setKeywordInput(event.target.value);setFieldErrors((current)=>({...current,keyword:''}));}} maxLength={100} error={fieldErrors.keyword} />
      {catalog && <><CountryPicker id="public-country-filter" label="Country" catalog={catalog} value={country} onChange={(value)=>{setCountry(value);setCityId('');setFieldErrors((current)=>({...current,country:''}));setPage(1);}} error={fieldErrors.country} /><CityPicker id="public-city-filter" label="City" catalog={catalog} countryCode={country || undefined} value={cityId} onChange={(value)=>{setCityId(value);setFieldErrors((current)=>({...current,cityId:''}));setPage(1);}} error={fieldErrors.cityId} /></>}
      <TextField id="public-min-days" label="Minimum days" type="number" min="0" max="60" value={minDuration} onChange={(event)=>{setMinDuration(event.target.value);setFieldErrors((current)=>({...current,minDuration:''}));setPage(1);}} error={fieldErrors.minDuration} />
      <TextField id="public-max-days" label="Maximum days" type="number" min="0" max="60" value={maxDuration} onChange={(event)=>{setMaxDuration(event.target.value);setFieldErrors((current)=>({...current,maxDuration:''}));setPage(1);}} error={fieldErrors.maxDuration} />
      <div className="flex flex-wrap justify-end gap-2 sm:col-span-2 lg:col-span-3"><Button type="submit">Search</Button><Button type="button" variant="outline" onClick={clear}>Clear</Button></div>
    </form></Card>
    {loading?<div role="status" className="flex justify-center py-16"><Spinner label="Searching public itineraries…" /></div>:error?<FeedbackMessage tone="error" title="Search unavailable" action={<Button variant="outline" onClick={()=>setRetry((value)=>value+1)}>Retry</Button>}>{error}</FeedbackMessage>:items.length===0?<EmptyState title="No public trips found" description="Try another keyword or broaden your filters." actionText="Clear filters" onAction={clear}/>:<>
      <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-300" aria-live="polite">{total} public {total===1?'itinerary':'itineraries'}</p>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map((item)=><li key={item._id}><Card className="h-full"><div className="flex h-full flex-col"><h2 className="text-lg font-semibold">{item.title}</h2><p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">{item.countries.map((value)=>value.name).join(', ')}</p><p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{item.numberOfDays} {item.numberOfDays===1?'day':'days'} · {new Date(item.startDate).toLocaleDateString()}</p>{item.author&&<p className="mt-3 text-sm">Shared by {item.author.name}</p>}<Link className="mt-auto inline-flex min-h-11 items-center pt-4 font-medium text-blue-700 underline-offset-4 hover:underline dark:text-blue-300" href={`/itineraries/explore/${encodeURIComponent(item._id)}`}>View public itinerary<span className="sr-only">: {item.title}</span></Link></div></Card></li>)}</ul>
      <nav aria-label="Public itinerary pages" className="mt-8 flex items-center justify-between"><Button variant="outline" disabled={page<=1} onClick={()=>setPage((value)=>value-1)}>Previous</Button><span aria-live="polite" className="text-sm">Page {page} of {totalPages}</span><Button variant="outline" disabled={page>=totalPages} onClick={()=>setPage((value)=>value+1)}>Next</Button></nav>
    </>}
  </Container></div>;
}
