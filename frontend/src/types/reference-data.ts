export interface ReferenceCountry {
  code: string;
  name: string;
  currency: string | null;
}

export interface ReferenceCity {
  city_id: string;
  name: string;
  country_code: string;
}

export interface ReferenceAttraction {
  attraction_id: string;
  name: string;
  city_id: string;
}

export interface ReferenceCatalog {
  countries: ReferenceCountry[];
  cities: ReferenceCity[];
  attractions: ReferenceAttraction[];
}
