
import React, { useState } from 'react';
import { Property } from '../types';

interface PropertyCardProps {
  property: Property;
  onCompareToggle: (id: string) => void;
  isComparing: boolean;
  onClick: (id: string) => void;
}

const PropertyCard: React.FC<PropertyCardProps> = ({ property, onCompareToggle, isComparing, onClick }) => {
  const [imgError, setImgError] = useState(false);
  const [loading, setLoading] = useState(true);

  const fallbackImage = "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200";

  return (
    <div 
      className="group bg-white overflow-hidden shadow-sm hover:shadow-2xl transition-all duration-700 cursor-pointer border border-gray-100 flex flex-col h-full rounded-[0.5rem]"
      onClick={() => onClick(property.id)}
    >
      <div className="relative overflow-hidden h-80 bg-luxury-black/5">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-luxury-white animate-pulse">
            <span className="text-[10px] text-gold font-black uppercase tracking-[0.3em]">Curating Asset...</span>
          </div>
        )}
        <img 
          src={imgError ? fallbackImage : property.images[0]} 
          alt={property.title}
          onLoad={() => setLoading(false)}
          onError={() => {
            setImgError(true);
            setLoading(false);
          }}
          className={`w-full h-full object-cover group-hover:scale-110 transition-transform duration-[1.5s] ${loading ? 'opacity-0' : 'opacity-100'}`}
        />
        
        <div className="absolute top-5 left-5 flex flex-col gap-1.5 z-10">
          <div className="bg-gold text-luxury-black text-[9px] uppercase tracking-widest px-4 py-1.5 font-black shadow-lg">
            {property.status}
          </div>
          {property.isFeatured && (
            <div className="bg-luxury-black text-gold text-[9px] uppercase tracking-widest px-4 py-1.5 font-black shadow-lg">
              Featured
            </div>
          )}
        </div>
        
        {/* Compare/Save Toggle */}
        <button 
          onClick={(e) => {
            e.stopPropagation();
            onCompareToggle(property.id);
          }}
          className={`absolute top-5 right-5 p-2 rounded-lg transition-all duration-300 z-10 shadow-lg ${
            isComparing ? 'bg-gold text-white scale-110' : 'bg-white/90 text-luxury-black hover:bg-gold hover:text-white'
          }`}
          title="Compare Portfolio Asset"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
             <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
          </svg>
        </button>

        <div className="absolute inset-0 bg-luxury-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-500 flex items-center justify-center backdrop-blur-[1px]">
          <div className="text-white border-2 border-white px-10 py-3 uppercase tracking-[0.4em] text-[10px] font-black hover:bg-white hover:text-luxury-black transition-all">
            View Details
          </div>
        </div>
      </div>

      <div className="p-8 flex flex-col flex-grow">
        <div className="text-luxury-grey text-[8px] uppercase tracking-[0.4em] font-black mb-4">
          {property.type} <span className="mx-2 text-gold opacity-50">•</span> {property.location}
        </div>
        <h3 className="luxury-heading text-xl mb-6 line-clamp-1 group-hover:text-gold transition-colors leading-relaxed">
          {property.title}
        </h3>
        <div className="mt-auto pt-6 border-t border-gray-50 flex items-center justify-between">
          <span className="text-gold font-serif text-2xl tracking-tight">{property.price}</span>
          <div className="flex gap-4 text-luxury-grey text-[9px] font-black uppercase tracking-[0.2em]">
            {property.bedrooms && <span>{property.bedrooms} BHK</span>}
            <span className="opacity-30">|</span>
            <span>{property.area}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PropertyCard;
