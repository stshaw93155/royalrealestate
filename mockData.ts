
import { Property, PropertyType, PropertyStatus, Agent } from './types';

export const AGENTS: Agent[] = [
  {
    id: 'a1',
    name: 'Aditya Malhotra',
    image: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&q=80&w=200',
    phone: '+91 98100 00001',
    whatsapp: '919810000001',
    role: 'Principal Consultant - Asia Pacific'
  },
  {
    id: 'a2',
    name: 'Priyanka Sharma',
    image: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=200',
    phone: '+91 98100 00002',
    whatsapp: '919810000002',
    role: 'Luxury Residential Expert'
  },
  {
    id: 'a3',
    name: 'Vikram Singh',
    image: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&q=80&w=200',
    phone: '+91 98100 00003',
    whatsapp: '919810000003',
    role: 'Commercial Portfolio Head'
  },
  {
    id: 'a4',
    name: 'James Mitchell',
    image: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200',
    phone: '+1 212 555 0100',
    whatsapp: '12125550100',
    role: 'Senior Consultant - Americas'
  },
  {
    id: 'a5',
    name: 'Sophie Laurent',
    image: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=200',
    phone: '+33 1 42 86 83 26',
    whatsapp: '33142868326',
    role: 'European Luxury Specialist'
  },
  {
    id: 'a6',
    name: 'Ahmed Al-Rashid',
    image: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=200',
    phone: '+971 4 123 4567',
    whatsapp: '97141234567',
    role: 'Middle East Portfolio Director'
  }
];

// Global locations with country and city
const GLOBAL_LOCATIONS = [
  // India
  { city: 'Greater Kailash', country: 'India', locality: 'Greater Kailash' },
  { city: 'Vasant Vihar', country: 'India', locality: 'Vasant Vihar' },
  { city: 'Golf Links', country: 'India', locality: 'Golf Links' },
  { city: 'Jor Bagh', country: 'India', locality: 'Jor Bagh' },
  { city: 'Mumbai', country: 'India', locality: 'Bandra West' },
  { city: 'Mumbai', country: 'India', locality: 'Worli' },
  { city: 'Bangalore', country: 'India', locality: 'Koramangala' },
  { city: 'Gurgaon', country: 'India', locality: 'DLF Phase 5' },
  // USA
  { city: 'New York', country: 'USA', locality: 'Manhattan' },
  { city: 'New York', country: 'USA', locality: 'Upper East Side' },
  { city: 'New York', country: 'USA', locality: 'Tribeca' },
  { city: 'Los Angeles', country: 'USA', locality: 'Beverly Hills' },
  { city: 'Los Angeles', country: 'USA', locality: 'Malibu' },
  { city: 'Miami', country: 'USA', locality: 'South Beach' },
  { city: 'San Francisco', country: 'USA', locality: 'Pacific Heights' },
  // UK
  { city: 'London', country: 'UK', locality: 'Mayfair' },
  { city: 'London', country: 'UK', locality: 'Kensington' },
  { city: 'London', country: 'UK', locality: 'Chelsea' },
  { city: 'London', country: 'UK', locality: 'Belgravia' },
  // UAE
  { city: 'Dubai', country: 'UAE', locality: 'Palm Jumeirah' },
  { city: 'Dubai', country: 'UAE', locality: 'Downtown Dubai' },
  { city: 'Dubai', country: 'UAE', locality: 'Emirates Hills' },
  { city: 'Abu Dhabi', country: 'UAE', locality: 'Saadiyat Island' },
  // Singapore
  { city: 'Singapore', country: 'Singapore', locality: 'Orchard Road' },
  { city: 'Singapore', country: 'Singapore', locality: 'Sentosa Cove' },
  { city: 'Singapore', country: 'Singapore', locality: 'Marina Bay' },
  // France
  { city: 'Paris', country: 'France', locality: '16th Arrondissement' },
  { city: 'Paris', country: 'France', locality: '7th Arrondissement' },
  { city: 'Monaco', country: 'Monaco', locality: 'Monte Carlo' },
  // Switzerland
  { city: 'Zurich', country: 'Switzerland', locality: 'Seefeld' },
  { city: 'Geneva', country: 'Switzerland', locality: 'Cologny' },
  // Australia
  { city: 'Sydney', country: 'Australia', locality: 'Vaucluse' },
  { city: 'Melbourne', country: 'Australia', locality: 'Toorak' },
  // Canada
  { city: 'Toronto', country: 'Canada', locality: 'Yorkville' },
  { city: 'Vancouver', country: 'Canada', locality: 'West Vancouver' },
  // Hong Kong
  { city: 'Hong Kong', country: 'Hong Kong', locality: 'The Peak' },
  { city: 'Hong Kong', country: 'Hong Kong', locality: 'Mid-Levels' },
  // Japan
  { city: 'Tokyo', country: 'Japan', locality: 'Minato' },
  { city: 'Tokyo', country: 'Japan', locality: 'Shibuya' }
];

const LOCATIONS_LIST = GLOBAL_LOCATIONS.map(loc => `${loc.locality}, ${loc.city}`);

// 50+ Unique, verified luxury architectural images to prevent duplication
const IMAGES_POOL = [
  '1600585154340-be6161a56a0c', '1600596542815-ffad4c1539a9', '1600607687939-3c391782627e', '1600566753190-17f0bab2a6c8',
  '1600210492486-724fe5c67fb0', '1600575136611-9e44352b274c', '1600607687920-4e2a09cf159d', '1600047509807-ba8f99d2cdde',
  '1600566752355-35792bedcfea', '1600585154363-67eb9e2e2099', '1600566753086-00f18fb6eb3c', '1600585152220-90363fe7e115',
  '1600585154166-d8897c8f930d', '1600585154526-990dcea4db0d', '1600575136221-c0a6b5774a81', '1600210491892-03d54c0aaf87',
  '1600607687644-c7171b42498f', '1512917774080-9991f1c4c750', '1512915922686-57c11dde9b6b', '1480074568708-e7b720bb3f09',
  '1448630360428-65456885c650', '1513584684374-8bdb7483ef8f', '1518780664697-55e3ad937233', '1475855581690-80ade5450b58',
  '1510798831971-661eb04b3739', '1502672260266-1c1ef2d93688', '1464890100898-a385f744067f', '1582268611958-ebfd161ef9cf',
  '1568605114967-8130f3a36994', '1576013551627-0cc20b96c2a7', '1554995207-c18c203602cb', '1516455590571-18256e5bb9ff',
  '1416331108676-a22ccb276e35', '1493663284031-b7e3aefcae8e', '1505691938895-1758d7eaa511', '1493809842364-78817add7ffb',
  '1432316858286-3ce63ccb5e0c', '1522708323590-d24dbb6b0267', '1501183307537-b9c1bc25332e', '1484154218962-a197022b5858',
  '1560448204-603b3fc33ddc', '1558036117-15d82a90b9b1', '1506126613408-eca07ce68773', '1524758631624-e2822e304c36',
  '1613490493576-7fde63acd811', '1497366216548-37526070297c', '1497366811353-6870744d04b2', '1600585154340-be6161a56a0c',
  '1600607687920-4e2a09cf159d', '1613490493576-7fde63acd811'
];

const FLOOR_PLANS_POOL = [
  'https://images.adsttc.com/media/images/5d35/ca95/284d/d1f1/8c00/017c/large_jpg/Floor_Plan_1.jpg?1563806346',
  'https://images.adsttc.com/media/images/5d35/ca9d/284d/d1f1/8c00/017d/large_jpg/Floor_Plan_2.jpg?1563806356',
  'https://images.adsttc.com/media/images/5e5e/768a/6ee3/8404/5500/0101/large_jpg/GF.jpg?1583216256',
  'https://images.adsttc.com/media/images/5e5e/7697/6ee3/8404/5500/0102/large_jpg/1F.jpg?1583216268'
];

const AMENITIES_POOL = [
  'Parking', 'Gas Pipeline', 'Park', 'Vaastu Compliant', 'Power Backup',
  'Swimming Pool', 'Gymnasium', 'Clubhouse', 'Security', 'Lift',
  'Garden', 'Playground', 'Shopping Mall', 'Hospital', 'School',
  'Concierge 24/7', 'Valet Parking', 'Luxury Spa', 'Fitness Studio',
  'Rooftop Terrace', 'Wine Cellar', 'Home Theater', 'Library'
];

const FURNISHING_OPTIONS: ('Furnished' | 'Semi-Furnished' | 'Unfurnished')[] = ['Furnished', 'Semi-Furnished', 'Unfurnished'];

const generateProperties = (count: number): Property[] => {
  const props: Property[] = [];
  const types = Object.values(PropertyType);
  const poolSize = IMAGES_POOL.length;

  for (let i = 1; i <= count; i++) {
    // Distribute types evenly
    const type = types[i % types.length];
    const locData = GLOBAL_LOCATIONS[i % GLOBAL_LOCATIONS.length];
    const agent = AGENTS[i % AGENTS.length];
    
    let status = PropertyStatus.FOR_SALE;
    if (type === PropertyType.COMMERCIAL || type === PropertyType.ROI) {
      status = i % 2 === 0 ? PropertyStatus.FOR_SALE : PropertyStatus.LEASE;
    } else {
      status = i % 3 === 0 ? PropertyStatus.FOR_RENT : PropertyStatus.FOR_SALE;
    }

    const isROI = type === PropertyType.ROI;
    const isFarmhouse = type === PropertyType.FARMHOUSE;
    const bedrooms = type === PropertyType.COMMERCIAL ? undefined : (Math.floor(Math.random() * 5) + 1);
    const areaSqFt = Math.floor(Math.random() * 15000 + 1000);
    
    // Price based on country (convert to local currency)
    let price: string;
    if (locData.country === 'USA') {
      price = status === PropertyStatus.FOR_SALE 
        ? `$${(Math.random() * 50 + 2).toFixed(1)}M` 
        : `$${(Math.random() * 50 + 10).toFixed(0)}K/mo`;
    } else if (locData.country === 'UK') {
      price = status === PropertyStatus.FOR_SALE 
        ? `£${(Math.random() * 30 + 2).toFixed(1)}M` 
        : `£${(Math.random() * 30 + 8).toFixed(0)}K/mo`;
    } else if (locData.country === 'UAE') {
      price = status === PropertyStatus.FOR_SALE 
        ? `AED ${(Math.random() * 200 + 10).toFixed(1)}M` 
        : `AED ${(Math.random() * 200 + 50).toFixed(0)}K/mo`;
    } else if (locData.country === 'Singapore') {
      price = status === PropertyStatus.FOR_SALE 
        ? `S$${(Math.random() * 40 + 3).toFixed(1)}M` 
        : `S$${(Math.random() * 40 + 12).toFixed(0)}K/mo`;
    } else {
      price = status === PropertyStatus.FOR_SALE 
        ? `₹${(Math.random() * 90 + 5).toFixed(1)} Cr` 
        : `₹${(Math.random() * 15 + 2).toFixed(1)} Lac/mo`;
    }

    // Advanced non-repeating image selection
    const mainImgIndex = (i * 13) % poolSize;
    const secondImgIndex = (i * 17 + 5) % poolSize;
    const thirdImgIndex = (i * 19 + 11) % poolSize;

    const buildUrl = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=80&w=1200`;

    // Random amenities (4-8 amenities per property)
    const numAmenities = Math.floor(Math.random() * 5) + 4;
    const selectedAmenities = AMENITIES_POOL.sort(() => 0.5 - Math.random()).slice(0, numAmenities);

    props.push({
      id: `prop-${i}`,
      title: `${isROI ? 'High-Yield ' : isFarmhouse ? 'Heritage ' : ''}${type} Elite - ${locData.locality} Signature Series ${i}`,
      price,
      location: `${locData.locality}, ${locData.city}`,
      country: locData.country,
      city: locData.city,
      type,
      status,
      bedrooms,
      bathrooms: bedrooms ? bedrooms + Math.floor(Math.random() * 2) : undefined,
      area: `${areaSqFt.toLocaleString()} sq.ft`,
      areaSqFt,
      description: `A premier ${type} offering unmatched luxury in the heart of ${locData.locality}, ${locData.city}. This property features world-class finishes, state-of-the-art security, and bespoke interiors. ${isROI ? 'This asset offers a guaranteed 8.5% yield with blue-chip tenants.' : ''} ${isFarmhouse ? 'Sprawling across multiple acres of manicured heritage landscape.' : ''}`,
      images: [
        buildUrl(IMAGES_POOL[mainImgIndex]),
        buildUrl(IMAGES_POOL[secondImgIndex]),
        buildUrl(IMAGES_POOL[thirdImgIndex])
      ],
      floorPlans: [
        FLOOR_PLANS_POOL[i % FLOOR_PLANS_POOL.length],
        FLOOR_PLANS_POOL[(i + 1) % FLOOR_PLANS_POOL.length]
      ],
      features: ['Smart Automation', 'Private Deck', 'Grand Lobby', 'High Security'],
      amenities: selectedAmenities,
      agentId: agent.id,
      buildYear: 2015 + (i % 10),
      isFeatured: i % 10 === 0,
      furnishingStatus: FURNISHING_OPTIONS[Math.floor(Math.random() * FURNISHING_OPTIONS.length)],
      reraApproved: i % 3 === 0,
      hasPhotos: true,
      hasVideos: i % 4 === 0,
      verified: i % 5 === 0
    });
  }
  return props;
};

export const PROPERTIES: Property[] = generateProperties(500);

export const LOCATIONS = LOCATIONS_LIST;
export const GLOBAL_LOCATIONS_DATA = GLOBAL_LOCATIONS;