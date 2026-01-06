
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { PROPERTIES, LOCATIONS, AGENTS, GLOBAL_LOCATIONS_DATA } from './mockData';
import { Property, PropertyType, PropertyStatus, Agent } from './types';
import PropertyCard from './components/PropertyCard';
import { getPropertyInsights, getAIRecommendation } from './services/gemini';
import { GoogleGenAI } from "@google/genai";

// --- AI Chatbot Component ---

// Natural language query parser
const parsePropertyQuery = async (query: string): Promise<{
  location?: string;
  maxPrice?: number;
  minPrice?: number;
  type?: string;
  bedrooms?: number;
  status?: string;
  isSearchQuery: boolean;
}> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    // Get available locations and types
    const locations = LOCATIONS.join(', ');
    const types = ['Residential', 'Commercial', 'Farmhouses / Villas', 'ROI Properties'];
    
    const prompt = `You are a real estate query parser. Extract property search filters from this user query: "${query}"

Available locations: ${locations}
Available types: ${types.join(', ')}

Return ONLY a JSON object with this exact structure (use null for missing values):
{
  "location": "extracted location name matching one from the list above, or null",
  "maxPrice": number in crores (e.g., "under 50 cr" = 50, "below 30 crore" = 30, "less than 25" = 25) or null,
  "minPrice": number in crores (e.g., "above 10 cr" = 10, "more than 20" = 20) or null,
  "type": "Residential" or "Commercial" or "Farmhouses / Villas" or "ROI Properties" or null,
  "bedrooms": number (e.g., "3 bhk" = 3, "4 bedroom" = 4, "2bhk" = 2) or null,
  "status": "For Sale" or "For Rent" or "Lease" or null,
  "isSearchQuery": true if query is about searching/finding/showing properties, false for general questions
}

Important:
- Match location names exactly from the available list (case-insensitive matching)
- Convert all prices to crores (e.g., "50 lakh" = 0.5, "2 crore" = 2)
- "isSearchQuery" should be true for: show, find, search, list, get, display, properties, homes, houses, apartments, etc.
- "isSearchQuery" should be false for: what, how, who, when, why, contact, phone, email, about, help, etc.

Examples:
- "show me properties under 50 cr in jor bagh" -> {"location": "Jor Bagh", "maxPrice": 50, "isSearchQuery": true, "type": null, "bedrooms": null, "status": null, "minPrice": null}
- "properties in greater kailash" -> {"location": "Greater Kailash", "isSearchQuery": true, "maxPrice": null, "minPrice": null, "type": null, "bedrooms": null, "status": null}
- "find 3 bhk residential properties under 30 crore" -> {"type": "Residential", "bedrooms": 3, "maxPrice": 30, "isSearchQuery": true, "location": null, "minPrice": null, "status": null}
- "what is your phone number" -> {"isSearchQuery": false, "location": null, "maxPrice": null, "minPrice": null, "type": null, "bedrooms": null, "status": null}

Return ONLY valid JSON, no markdown, no code blocks, no explanations.`;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        temperature: 0.1, // Lower temperature for more consistent parsing
      }
    });

    const responseText = response.text?.trim() || '{}';
    // Clean the response to extract JSON - remove markdown code blocks if present
    let jsonStr = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
    jsonStr = jsonMatch ? jsonMatch[0] : '{}';
    
    const parsed = JSON.parse(jsonStr);
    
    // Normalize location name to match available locations
    if (parsed.location) {
      const matchedLocation = LOCATIONS.find(loc => 
        loc.toLowerCase().includes(parsed.location.toLowerCase()) ||
        parsed.location.toLowerCase().includes(loc.toLowerCase())
      );
      if (matchedLocation) {
        parsed.location = matchedLocation;
      }
    }
    
    return parsed;
  } catch (error) {
    console.error("Query parsing error:", error);
    // Fallback: try simple keyword matching
    const lowerQuery = query.toLowerCase();
    const isSearchQuery = /(show|find|search|list|get|display|properties|homes|houses|apartments)/i.test(query);
    
    // Simple location extraction
    let location: string | undefined;
    for (const loc of LOCATIONS) {
      if (lowerQuery.includes(loc.toLowerCase())) {
        location = loc;
        break;
      }
    }
    
    // Simple price extraction
    const priceMatch = query.match(/(\d+)\s*(cr|crore|lakh|lac)/i);
    let maxPrice: number | undefined;
    if (priceMatch) {
      let value = parseFloat(priceMatch[1]);
      if (priceMatch[2].toLowerCase().includes('lakh') || priceMatch[2].toLowerCase().includes('lac')) {
        value = value / 100; // Convert to crores
      }
      if (/under|below|less|upto|maximum|max/i.test(query)) {
        maxPrice = value;
      }
    }
    
    return {
      location,
      maxPrice,
      isSearchQuery: isSearchQuery || !!location
    };
  }
};

// Filter properties based on criteria
const filterProperties = (filters: {
  location?: string;
  maxPrice?: number;
  minPrice?: number;
  type?: string;
  bedrooms?: number;
  status?: string;
}): Property[] => {
  return PROPERTIES.filter(prop => {
    // Location filter
    if (filters.location) {
      const locationMatch = prop.location.toLowerCase().includes(filters.location.toLowerCase());
      if (!locationMatch) return false;
    }

    // Price filter
    if (filters.maxPrice || filters.minPrice) {
      const priceStr = prop.price.replace(/[₹,]/g, '').toLowerCase();
      const priceMatch = priceStr.match(/(\d+\.?\d*)\s*(cr|lac|crore|lakh)/i);
      
      if (priceMatch) {
        let priceInCr = parseFloat(priceMatch[1]);
        const unit = priceMatch[2].toLowerCase();
        
        // Convert to crores
        if (unit.includes('lac') || unit.includes('lakh')) {
          priceInCr = priceInCr / 100; // Convert lakhs to crores
        }
        
        if (filters.maxPrice && priceInCr > filters.maxPrice) return false;
        if (filters.minPrice && priceInCr < filters.minPrice) return false;
      }
    }

    // Type filter
    if (filters.type) {
      if (!prop.type.toLowerCase().includes(filters.type.toLowerCase())) return false;
    }

    // Bedrooms filter
    if (filters.bedrooms && prop.bedrooms !== undefined) {
      if (prop.bedrooms !== filters.bedrooms) return false;
    }

    // Status filter
    if (filters.status) {
      if (prop.status !== filters.status) return false;
    }

    return true;
  });
};

const AIChatbot = ({ onNavigate }: { onNavigate?: (page: string) => void }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<{ role: 'user' | 'bot'; text: string; properties?: Property[] }[]>([
    { role: 'bot', text: 'Welcome to Royale Realtors. I am your personal luxury real estate advisor for global properties. How can I assist you today? Try asking: "Show me properties under $10M in Manhattan" or "Find residential properties in London" or "Properties in Dubai under AED 50M"' }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    
    const userMessage = input.trim();
    setMessages(prev => [...prev, { role: 'user', text: userMessage }]);
    setInput('');
    setIsLoading(true);

    try {
      // First, try to parse the query for property search
      const parsedQuery = await parsePropertyQuery(userMessage);
      
      if (parsedQuery.isSearchQuery) {
        // Filter properties based on parsed criteria
        const filteredProperties = filterProperties(parsedQuery);
        
        if (filteredProperties.length > 0) {
          const criteriaText = [
            parsedQuery.location && `in ${parsedQuery.location}`,
            parsedQuery.maxPrice && `under ₹${parsedQuery.maxPrice} Cr`,
            parsedQuery.minPrice && `above ₹${parsedQuery.minPrice} Cr`,
            parsedQuery.type && `type: ${parsedQuery.type}`,
            parsedQuery.bedrooms && `${parsedQuery.bedrooms} BHK`,
            parsedQuery.status && parsedQuery.status
          ].filter(Boolean).join(', ');

          const displayCount = Math.min(filteredProperties.length, 10);
          const moreText = filteredProperties.length > 10 ? ` (showing ${displayCount} of ${filteredProperties.length})` : '';

          setMessages(prev => [...prev, { 
            role: 'bot', 
            text: `I found ${filteredProperties.length} propert${filteredProperties.length === 1 ? 'y' : 'ies'} ${criteriaText || 'matching your criteria'}${moreText}. Click on any property to view details:`,
            properties: filteredProperties.slice(0, 10) // Limit to 10 for display
          }]);
        } else {
          const suggestions = [];
          if (parsedQuery.location) suggestions.push(`try a different location`);
          if (parsedQuery.maxPrice) suggestions.push(`increase your budget`);
          if (parsedQuery.type) suggestions.push(`try a different property type`);
          
          setMessages(prev => [...prev, { 
            role: 'bot', 
            text: `I couldn't find any properties matching your criteria. ${suggestions.length > 0 ? `You could ${suggestions.join(' or ')}. ` : ''}Would you like to search again? Try: "Show me properties in Greater Kailash" or "Find residential properties under 30 cr"` 
          }]);
        }
      } else {
        // General AI response for non-search queries
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        
        // Create context about available properties
        const propertySummary = `We have ${PROPERTIES.length} properties available. Locations include: ${LOCATIONS.slice(0, 10).join(', ')}. Price ranges from ₹2 Cr to ₹100+ Cr.`;
        
      const response = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: `You are the Royale Assistant for Royale Realtors, a global luxury real estate platform. Provide ultra-luxury real estate advice for high-net-worth individuals interested in properties worldwide including New York, London, Dubai, Singapore, Paris, Mumbai, and other premium locations. 

${propertySummary}

Be professional, sophisticated, and helpful. If the user asks about properties, guide them to use search queries like "show me properties under X cr in location" or "find properties in location".

User query: ${userMessage}`,
        });
        
        setMessages(prev => [...prev, { 
          role: 'bot', 
          text: response.text || "I apologize, but I'm having trouble retrieving that information right now. Please connect with our consultants directly." 
        }]);
      }
    } catch (err) {
      console.error("Chatbot error:", err);
      setMessages(prev => [...prev, { 
        role: 'bot', 
        text: "Our concierge services are currently busy. Please try again or call us directly at +91 11 4500 0000." 
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed bottom-10 right-10 z-[100]">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="w-16 h-16 bg-luxury-black text-gold rounded-full shadow-2xl flex items-center justify-center hover:scale-110 transition-transform active:scale-95 border border-gold/20"
      >
        {isOpen ? (
          <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/></svg>
        ) : (
          <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"/></svg>
        )}
      </button>

      <div className={`absolute bottom-20 right-0 w-[400px] bg-white rounded-[2.5rem] shadow-[0_30px_60px_-15px_rgba(0,0,0,0.3)] border border-gray-100 flex flex-col transition-all duration-500 origin-bottom-right ${isOpen ? 'scale-100 opacity-100' : 'scale-0 opacity-0 pointer-events-none'}`}>
        <div className="p-8 bg-luxury-black text-white rounded-t-[2.5rem] flex items-center gap-4">
          <div className="w-12 h-12 bg-gold/20 rounded-full flex items-center justify-center border border-gold/30">
            <span className="text-gold font-serif text-xl">R</span>
          </div>
          <div>
            <h4 className="luxury-heading text-lg">Royale Assistant</h4>
            <p className="text-[10px] uppercase tracking-widest text-gold font-black flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span> Concierge Active
            </p>
          </div>
        </div>

        <div ref={scrollRef} className="flex-grow h-[500px] overflow-y-auto p-8 space-y-6 scroll-smooth">
          {messages.map((m, i) => (
            <div key={i} className="space-y-4">
              <div className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] p-5 rounded-[1.5rem] text-sm leading-relaxed ${m.role === 'user' ? 'bg-gold text-luxury-black font-medium' : 'bg-luxury-white text-luxury-black'}`}>
                {m.text}
                </div>
              </div>
              
              {/* Display properties if available */}
              {m.properties && m.properties.length > 0 && (
                <div className="space-y-3 max-w-[90%]">
                  {m.properties.map((prop) => (
                    <div 
                      key={prop.id}
                      onClick={() => {
                        setIsOpen(false);
                        onNavigate && onNavigate(`detail-${prop.id}`);
                      }}
                      className="bg-white border-2 border-gold/20 rounded-2xl p-4 cursor-pointer hover:border-gold hover:shadow-lg transition-all group"
                    >
                      <div className="flex gap-4">
                        <img 
                          src={prop.images[0]} 
                          alt={prop.title}
                          className="w-20 h-20 object-cover rounded-xl flex-shrink-0"
                          onError={(e) => {
                            e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=200';
                          }}
                        />
                        <div className="flex-grow min-w-0">
                          <h4 className="font-serif text-sm text-luxury-black mb-1 line-clamp-1 group-hover:text-gold transition-colors">{prop.title}</h4>
                          <p className="text-xs text-luxury-black/60 mb-2 line-clamp-1">{prop.location}</p>
                          <div className="flex items-center justify-between">
                            <span className="text-gold font-serif text-sm font-bold">{prop.price}</span>
                            {prop.bedrooms && (
                              <span className="text-xs text-luxury-black/50">{prop.bedrooms} BHK</span>
                            )}
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            <span className="text-[9px] bg-gold/10 text-gold px-2 py-0.5 rounded-full uppercase tracking-wider font-black">{prop.status}</span>
                            <span className="text-[9px] text-luxury-black/50 uppercase">{prop.type}</span>
                          </div>
                        </div>
              </div>
                    </div>
                  ))}
                  {m.properties.length >= 10 && (
                    <button
                      onClick={() => {
                        setIsOpen(false);
                        onNavigate && onNavigate('properties');
                      }}
                      className="w-full bg-gold/10 text-gold py-3 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-gold hover:text-luxury-black transition-all"
                    >
                      View All Properties →
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-luxury-white p-5 rounded-[1.5rem] flex gap-2">
                <div className="w-2 h-2 bg-gold rounded-full animate-bounce"></div>
                <div className="w-2 h-2 bg-gold rounded-full animate-bounce [animation-delay:0.2s]"></div>
                <div className="w-2 h-2 bg-gold rounded-full animate-bounce [animation-delay:0.4s]"></div>
              </div>
            </div>
          )}
        </div>

        <div className="p-8 border-t border-gray-50 flex gap-4">
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Try: 'Show me properties under 50 cr in Jor Bagh'..."
            className="flex-grow bg-luxury-white border-none py-4 px-6 rounded-full text-sm outline-none focus:ring-1 focus:ring-gold/30"
          />
          <button onClick={handleSend} className="bg-luxury-black text-gold p-4 rounded-full hover:scale-105 active:scale-95 transition-all">
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20"><path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z"/></svg>
          </button>
        </div>
      </div>
    </div>
  );
};

// --- Extended Page Components ---

const SERVING_AREAS = [
  "Greater Kailash", "Panchsheel Park", "Vasant Vihar", "Shanti Niketan", 
  "Chanakyapuri", "Prithviraj Road", "Amrita Shergill Marg", "Golf Links",
  "Jor Bagh", "Sunder Nagar", "DLF Phase 1", "DLF Phase 5", "Golf Course Road",
  "Sohna Road", "Cyber City", "Ambience Island", "Nirvana Country",
  "Chhatarpur Farms", "Westend", "Anand Niketan", "Neeti Bagh", "Gulmohar Park"
];

// --- Floor Plan Viewer Component ---

const FloorPlanViewer = ({ src }: { src: string }) => {
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const handleZoomIn = () => setScale(prev => Math.min(prev + 0.2, 3));
  const handleZoomOut = () => setScale(prev => Math.max(prev - 0.2, 0.5));
  const handleReset = () => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    setStartPos({ x: e.clientX - position.x, y: e.clientY - position.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setPosition({
      x: e.clientX - startPos.x,
      y: e.clientY - startPos.y
    });
  };

  const handleMouseUp = () => setIsDragging(false);

  return (
    <div className="relative w-full h-[600px] bg-luxury-black/5 rounded-[2rem] overflow-hidden group cursor-grab active:cursor-grabbing border border-gray-100">
      <div 
        ref={containerRef}
        className="w-full h-full flex items-center justify-center"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <img 
          src={src || 'https://images.adsttc.com/media/images/5d35/ca95/284d/d1f1/8c00/017c/large_jpg/Floor_Plan_1.jpg?1563806346'} 
          alt="Property Floor Plan" 
          draggable={false}
          className="max-w-full max-h-full transition-transform duration-200 ease-out select-none"
          style={{ 
            transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
          }}
          onError={(e) => {
            e.currentTarget.src = 'https://images.adsttc.com/media/images/5d35/ca95/284d/d1f1/8c00/017c/large_jpg/Floor_Plan_1.jpg?1563806346';
          }}
        />
      </div>

      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 bg-luxury-black/80 backdrop-blur-md px-6 py-3 rounded-full flex items-center gap-6 shadow-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300">
        <button onClick={handleZoomOut} className="text-white hover:text-gold transition-colors p-2">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 12H4"/></svg>
        </button>
        <div className="text-white font-serif text-sm w-12 text-center">{Math.round(scale * 100)}%</div>
        <button onClick={handleZoomIn} className="text-white hover:text-gold transition-colors p-2">
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4"/></svg>
        </button>
        <div className="w-px h-6 bg-white/20"></div>
        <button onClick={handleReset} className="text-gold uppercase text-[10px] font-black tracking-widest hover:text-white transition-colors">Reset</button>
      </div>
    </div>
  );
};

// --- Header Component ---

const Header = ({ onNavigate }: { onNavigate: (page: string) => void }) => {
  const [showPropMenu, setShowPropMenu] = useState(false);
  const [showServMenu, setShowServMenu] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 50);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleNav = (page: string) => {
    onNavigate(page);
    setMobileMenuOpen(false);
    setShowPropMenu(false);
    setShowServMenu(false);
  };

  return (
    <header className={`sticky top-0 z-50 transition-all duration-700 ${isScrolled ? 'bg-luxury-black/95 backdrop-blur-md py-2 shadow-2xl' : 'bg-luxury-black py-4'} text-white border-b border-gold/10`}>
      <div className="container mx-auto px-6 flex items-center justify-between">
        <div 
          className="flex flex-col cursor-pointer group transition-transform duration-300 hover:scale-[1.02]" 
          onClick={() => handleNav('home')}
        >
          <span className="text-2xl font-serif text-gold tracking-tighter leading-none uppercase group-hover:text-white transition-colors">Royale Realtors</span>
          <span className="text-[10px] tracking-[0.4em] text-white/70 group-hover:text-gold transition-colors">GLOBAL LUXURY REALTY</span>
        </div>
        
        <nav className="hidden lg:flex items-center gap-10">
          <button onClick={() => handleNav('home')} className="relative gold-underline text-[11px] uppercase tracking-[0.2em] font-medium hover:text-gold transition-colors py-2">Home</button>
          <button onClick={() => handleNav('about')} className="relative gold-underline text-[11px] uppercase tracking-[0.2em] font-medium hover:text-gold transition-colors py-2">About</button>
          
          <div className="relative group" onMouseEnter={() => setShowPropMenu(true)} onMouseLeave={() => setShowPropMenu(false)}>
            <button className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] font-medium hover:text-gold transition-colors py-2">
              Properties <span className={`text-[8px] transition-transform duration-300 ${showPropMenu ? 'rotate-180' : ''}`}>▼</span>
            </button>
            <div className={`absolute top-full left-0 w-64 bg-luxury-black border border-gold/20 shadow-2xl transition-all duration-500 origin-top ${showPropMenu ? 'opacity-100 visible scale-y-100 translate-y-0' : 'opacity-0 invisible scale-y-95 -translate-y-2'}`}>
              <div className="p-4 grid gap-3">
                <button onClick={() => handleNav('properties-residential')} className="text-left text-[10px] uppercase tracking-widest hover:text-gold hover:translate-x-2 transition-all">Residential</button>
                <button onClick={() => handleNav('properties-commercial')} className="text-left text-[10px] uppercase tracking-widest hover:text-gold hover:translate-x-2 transition-all">Commercial</button>
                <button onClick={() => handleNav('properties-farmhouse')} className="text-left text-[10px] uppercase tracking-widest hover:text-gold hover:translate-x-2 transition-all">Farmhouses & Villas</button>
                <button onClick={() => handleNav('properties-roi')} className="text-left text-[10px] uppercase tracking-widest hover:text-gold hover:translate-x-2 transition-all">ROI Properties</button>
              </div>
            </div>
          </div>

          <div className="relative group" onMouseEnter={() => setShowServMenu(true)} onMouseLeave={() => setShowServMenu(false)}>
            <button className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] font-medium hover:text-gold transition-colors py-2">
              Services <span className={`text-[8px] transition-transform duration-300 ${showServMenu ? 'rotate-180' : ''}`}>▼</span>
            </button>
            <div className={`absolute top-full left-0 w-64 bg-luxury-black border border-gold/20 shadow-2xl transition-all duration-500 origin-top ${showServMenu ? 'opacity-100 visible scale-y-100 translate-y-0' : 'opacity-0 invisible scale-y-95 -translate-y-2'}`}>
              <div className="p-4 grid gap-3">
                <button onClick={() => handleNav('services-buy')} className="text-left text-[10px] uppercase tracking-widest hover:text-gold hover:translate-x-2 transition-all">Buy / Sell</button>
                <button onClick={() => handleNav('services-rent')} className="text-left text-[10px] uppercase tracking-widest hover:text-gold hover:translate-x-2 transition-all">Rent / Lease</button>
                <button onClick={() => handleNav('services-interior')} className="text-left text-[10px] uppercase tracking-widest hover:text-gold hover:translate-x-2 transition-all">Interior Projects</button>
                <button onClick={() => handleNav('services-turnkey')} className="text-left text-[10px] uppercase tracking-widest hover:text-gold hover:translate-x-2 transition-all">Turnkey Projects</button>
                <button onClick={() => handleNav('services-collaborations')} className="text-left text-[10px] uppercase tracking-widest hover:text-gold hover:translate-x-2 transition-all">Collaborations</button>
                <button onClick={() => handleNav('services-commercial-consulting')} className="text-left text-[10px] uppercase tracking-widest hover:text-gold hover:translate-x-2 transition-all">Commercial Consulting</button>
              </div>
            </div>
          </div>

          <button onClick={() => handleNav('contact')} className="relative gold-underline text-[11px] uppercase tracking-[0.2em] font-medium hover:text-gold transition-colors py-2">Contact</button>
        </nav>

        <div className="flex items-center gap-4">
          <button 
            onClick={() => handleNav('contact')} 
            className="hidden md:block bg-gold text-luxury-black px-8 py-3 text-[10px] font-black uppercase tracking-[0.3em] hover:bg-gold-light hover:scale-105 active:scale-95 transition-all rounded-full shadow-lg"
          >
            Book Visit
          </button>
          
          <button 
            className="lg:hidden p-2 text-gold focus:outline-none group relative w-10 h-10 flex items-center justify-center" 
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle mobile menu"
          >
            <div className="flex flex-col gap-1.5 w-6">
              <span className={`h-0.5 bg-gold transition-all duration-300 ${mobileMenuOpen ? 'rotate-45 translate-y-2 w-full' : 'w-full'}`}></span>
              <span className={`h-0.5 bg-gold transition-all duration-300 ${mobileMenuOpen ? 'opacity-0 translate-x-2' : 'w-3/4 self-end'}`}></span>
              <span className={`h-0.5 bg-gold transition-all duration-300 ${mobileMenuOpen ? '-rotate-45 -translate-y-2 w-full' : 'w-full'}`}></span>
            </div>
          </button>
        </div>
      </div>

      <div className={`lg:hidden fixed inset-0 z-40 bg-luxury-black transition-all duration-700 ease-[cubic-bezier(0.85,0,0.15,1)] ${mobileMenuOpen ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0'}`}>
        <div className="flex flex-col h-full justify-center items-center gap-8 text-center p-6 bg-[url('https://www.transparenttextures.com/patterns/dark-leather.png')]">
          <button onClick={() => handleNav('home')} className="text-3xl font-serif text-white uppercase tracking-[0.2em] hover:text-gold">Home</button>
          <button onClick={() => handleNav('about')} className="text-3xl font-serif text-white uppercase tracking-[0.2em] hover:text-gold">About</button>
            <button onClick={() => handleNav('properties')} className="text-xl text-white/80 uppercase tracking-widest hover:text-gold transition-colors">Portfolio</button>
          <button onClick={() => handleNav('contact')} className="text-3xl font-serif text-white uppercase tracking-[0.2em] hover:text-gold">Contact</button>
        </div>
      </div>
    </header>
  );
};

const Footer = ({ onNavigate }: { onNavigate: (page: string) => void }) => (
  <footer className="bg-luxury-black text-white pt-24 pb-12 relative overflow-hidden">
    <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-gold/50 to-transparent opacity-30"></div>
    <div className="container mx-auto px-6 relative z-10">
      <div className="grid lg:grid-cols-4 gap-16 mb-20">
        <div className="col-span-1 lg:col-span-2">
          <div className="text-4xl font-serif text-gold mb-8 uppercase tracking-tighter">Royale Realtors</div>
            <p className="text-white/80 text-sm max-w-lg leading-relaxed mb-10 font-light font-sans">
            Founded in 2005, Royale Realtors has established itself as the premier global boutique consultancy for ultra-high-net-worth individuals across 15+ countries.
          </p>
        </div>
        <div>
          <h4 className="text-gold uppercase tracking-[0.4em] text-[10px] font-black mb-10">Quick Links</h4>
          <ul className="space-y-5 text-[10px] uppercase tracking-widest font-bold font-sans">
            <li><button onClick={() => onNavigate('about')} className="text-white/70 hover:text-gold transition-colors">Our Legacy</button></li>
            <li><button onClick={() => onNavigate('properties')} className="text-white/70 hover:text-gold transition-colors">Portfolios</button></li>
            <li><button onClick={() => onNavigate('services')} className="text-white/70 hover:text-gold transition-colors">Bespoke Services</button></li>
            <li><button onClick={() => onNavigate('contact')} className="text-white/70 hover:text-gold transition-colors">Contact</button></li>
          </ul>
        </div>
        <div>
          <h4 className="text-gold uppercase tracking-[0.4em] text-[10px] font-black mb-10">Contact</h4>
          <p className="text-white text-lg font-serif mb-4">+91 11 4500 0000</p>
          <p className="text-white/70 text-[10px] uppercase tracking-widest font-bold">concierge@royalerealtors.com</p>
        </div>
      </div>
      <div className="border-t border-luxury-grey/10 pt-16 mb-16">
        <h4 className="text-gold uppercase tracking-[0.4em] text-[10px] font-black mb-10 text-center">Global Presence</h4>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-x-10 gap-y-6">
          {Array.from(new Set(GLOBAL_LOCATIONS_DATA.map(loc => `${loc.city}, ${loc.country}`))).slice(0, 18).map((location, idx) => {
            const [city, country] = location.split(', ');
            return (
              <button 
                key={idx} 
                onClick={() => onNavigate(`location-${city}`)} 
                className="text-left text-white/60 hover:text-gold transition-colors text-[10px] uppercase tracking-widest"
              >
                {city}, {country}
              </button>
            );
          })}
        </div>
      </div>
      <div className="text-center text-[10px] uppercase tracking-[0.3em] text-white/50">
        © 2024 Royale Realtors Global. All rights reserved.
      </div>
    </div>
  </footer>
);

// --- Page Components ---

const Home = ({ onNavigate }: { onNavigate: (page: string) => void }) => {
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    const handleScroll = () => setScrollY(window.scrollY);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => { window.removeEventListener('scroll', handleScroll); };
  }, []);

  const featured = useMemo(() => PROPERTIES.filter(p => p.isFeatured).slice(0, 3), []);

  return (
    <div className="animate-in fade-in duration-1000 overflow-hidden relative">
      <section className="relative h-[95vh] flex items-center justify-center overflow-hidden bg-luxury-black">
        <div className="absolute inset-0 bg-luxury-black/40 z-10"></div>
        
        {/* Cinematic Luxury Penthouse Tour YouTube Banner */}
        <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none scale-110">
          <iframe 
            src="https://www.youtube.com/embed/TWXNi3pC0zM?autoplay=1&mute=1&loop=1&playlist=TWXNi3pC0zM&controls=0&showinfo=0&autohide=1&modestbranding=1&rel=0&enablejsapi=1"
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[120vw] h-[120vh]"
            allow="autoplay; encrypted-media"
            style={{ transform: `translate(-50%, -50%) translateY(${scrollY * 0.05}px)` }}
          ></iframe>
        </div>

        <div className="relative z-20 text-center px-6">
          <div style={{ transform: `translateY(${scrollY * -0.05}px)` }} className="transition-all duration-700 ease-out">
            <span className="text-gold uppercase tracking-[0.8em] text-xs font-black mb-10 block animate-pulse">Established in Delhi Since 2005</span>
            <div className="flex flex-col gap-4 overflow-hidden mb-16">
              <h1 className="luxury-heading text-6xl md:text-[8rem] text-white leading-none drop-shadow-2xl">Legacy. Elegance. Exclusive.</h1>
            </div>
          </div>
          <button onClick={() => onNavigate('properties')} className="bg-gold text-luxury-black font-black uppercase tracking-[0.3em] text-[11px] px-12 py-5 rounded-full hover:bg-white hover:scale-105 transition-all shadow-2xl">Consult Portfolio</button>
        </div>
      </section>

      {/* Signature Assets Section with editorial design */}
      <section className="py-32 bg-white">
        <div className="container mx-auto px-6">
          <div className="flex flex-col md:flex-row justify-between items-end mb-24 gap-8">
            <div className="max-w-xl">
              <span className="text-gold uppercase tracking-[0.6em] mb-6 block text-xs font-black">Limited Edition Collection</span>
              <h2 className="luxury-heading text-6xl text-luxury-black leading-tight">Signature Assets</h2>
            </div>
            <button 
              onClick={() => onNavigate('properties')} 
              className="text-luxury-black border-b-2 border-gold pb-2 text-[10px] uppercase tracking-[0.4em] font-black hover:text-gold transition-all"
            >
              View Full Portfolio
            </button>
          </div>
          <div className="grid md:grid-cols-3 gap-16">
            {featured.map(p => (
              <PropertyCard 
                key={p.id} 
                property={p} 
                isComparing={false} 
                onCompareToggle={() => {}} 
                onClick={() => onNavigate(`detail-${p.id}`)} 
              />
            ))}
          </div>
        </div>
      </section>

      <CategoryMosaic onNavigate={onNavigate} scrollY={scrollY} />

      {/* Stats Section */}
      <section className="py-32 bg-luxury-black text-white relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute inset-0" style={{ backgroundImage: 'url("https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=2000")', backgroundSize: 'cover', backgroundPosition: 'center' }}></div>
        </div>
        <div className="container mx-auto px-6 relative z-10">
          <div className="text-center mb-20">
            <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Our Legacy</span>
            <h2 className="luxury-heading text-6xl mb-6">19 Years of Excellence</h2>
          </div>
          <div className="grid md:grid-cols-4 gap-12">
            <div className="text-center">
              <div className="text-6xl font-serif text-gold mb-4">₹5K+ Cr</div>
              <div className="text-luxury-grey text-sm uppercase tracking-[0.3em] font-black">Assets Consulted</div>
            </div>
            <div className="text-center">
              <div className="text-6xl font-serif text-gold mb-4">500+</div>
              <div className="text-luxury-grey text-sm uppercase tracking-[0.3em] font-black">Elite Clients</div>
            </div>
            <div className="text-center">
              <div className="text-6xl font-serif text-gold mb-4">150+</div>
              <div className="text-luxury-grey text-sm uppercase tracking-[0.3em] font-black">Premium Listings</div>
            </div>
            <div className="text-center">
              <div className="text-6xl font-serif text-gold mb-4">98%</div>
              <div className="text-luxury-grey text-sm uppercase tracking-[0.3em] font-black">Client Satisfaction</div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Locations Section */}
      <section className="py-32 bg-white">
        <div className="container mx-auto px-6">
          <div className="flex flex-col md:flex-row justify-between items-end mb-24 gap-8">
            <div className="max-w-xl">
              <span className="text-gold uppercase tracking-[0.6em] mb-6 block text-xs font-black">Prime Locations</span>
              <h2 className="luxury-heading text-6xl text-luxury-black leading-tight">Elite Addresses</h2>
              <p className="text-luxury-grey text-lg mt-6 font-light italic">Discover the most prestigious neighborhoods across the globe</p>
            </div>
            <button 
              onClick={() => onNavigate('properties')} 
              className="text-luxury-black border-b-2 border-gold pb-2 text-[10px] uppercase tracking-[0.4em] font-black hover:text-gold transition-all"
            >
              Explore All Locations
            </button>
          </div>
          <div className="grid md:grid-cols-3 gap-8">
            {[
              { city: 'New York', locality: 'Manhattan', country: 'USA' },
              { city: 'London', locality: 'Mayfair', country: 'UK' },
              { city: 'Dubai', locality: 'Palm Jumeirah', country: 'UAE' }
            ].map((locData, idx) => {
              const locProps = PROPERTIES.filter(p => p.city === locData.city && p.location.includes(locData.locality)).slice(0, 1)[0] || PROPERTIES.filter(p => p.city === locData.city).slice(0, 1)[0];
              return (
                <div 
                  key={`${locData.city}-${locData.locality}`}
                  onClick={() => onNavigate(`location-${locData.locality}`)}
                  className="relative rounded-[2.5rem] overflow-hidden group cursor-pointer h-[500px] shadow-2xl transition-all duration-500 hover:shadow-gold/20"
                >
                  <img 
                    src={locProps?.images[0] || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200'} 
                    alt={`${locData.locality}, ${locData.city} luxury properties`}
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-[2000ms]"
                    onError={(e) => {
                      e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200';
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-luxury-black via-black/40 to-transparent"></div>
                  <div className="absolute bottom-10 left-10 right-10">
                    <h3 className="text-white text-4xl font-serif mb-2 group-hover:text-gold transition-colors">{locData.locality}</h3>
                    <p className="text-white/80 text-sm uppercase tracking-[0.2em] font-black mb-1">{locData.city}, {locData.country}</p>
                    <p className="text-white/80 text-sm uppercase tracking-[0.2em] font-black mb-4">
                      {PROPERTIES.filter(p => p.city === locData.city).length} Exclusive Properties
                    </p>
                    <div className="text-gold text-[10px] uppercase tracking-[0.3em] font-black flex items-center gap-2">
                      Explore <span className="group-hover:translate-x-2 transition-transform">→</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Testimonials Section with Auto-Scroll */}
      <section className="py-32 bg-luxury-white overflow-hidden relative">
        <div className="container mx-auto px-6 mb-16">
          <div className="text-center">
            <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Client Testimonials</span>
            <h2 className="luxury-heading text-6xl text-luxury-black mb-6">Trusted by Elite</h2>
            <p className="text-luxury-black/70 text-lg max-w-2xl mx-auto font-light italic">Hear from our distinguished clients who have experienced the Royale Realtors difference</p>
          </div>
        </div>
        
        {/* Auto-scrolling carousel */}
        <div className="relative">
          {/* Gradient overlays for smooth fade effect */}
          <div className="absolute left-0 top-0 bottom-0 w-32 bg-gradient-to-r from-luxury-white to-transparent z-10 pointer-events-none"></div>
          <div className="absolute right-0 top-0 bottom-0 w-32 bg-gradient-to-l from-luxury-white to-transparent z-10 pointer-events-none"></div>
          
          <div className="flex gap-8 testimonials-scroll" style={{
            width: 'fit-content'
          }}>
            {[
              {
                name: 'James Mitchell',
                role: 'Investment Banker',
                image: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200',
                quote: 'Royale Realtors transformed our property search. Their global expertise in luxury markets from New York to London is unmatched.',
                property: 'Manhattan Penthouse',
                rating: 5
              },
              {
                name: 'Sophie Laurent',
                role: 'Luxury Brand Director',
                image: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=200',
                quote: 'Exceptional service and attention to detail. They found us the perfect commercial space in Dubai Marina.',
                property: 'Downtown Dubai Office',
                rating: 5
              },
              {
                name: 'Ahmed Al-Rashid',
                role: 'Real Estate Investor',
                image: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=200',
                quote: 'Their knowledge of global luxury properties is remarkable. We acquired a stunning villa in Monaco through their guidance.',
                property: 'Monte Carlo Villa',
                rating: 5
              },
              {
                name: 'David Chen',
                role: 'Tech Entrepreneur',
                image: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&q=80&w=200',
                quote: 'The team\'s professionalism and market insights helped us make the right investment decision in Singapore. Highly recommend their services.',
                property: 'Sentosa Cove Residence',
                rating: 5
              },
              {
                name: 'Emma Thompson',
                role: 'Luxury Brand Executive',
                image: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&q=80&w=200',
                quote: 'From initial consultation to final handover, every step was handled with utmost care. Truly a premium experience across borders.',
                property: 'Kensington Apartment',
                rating: 5
              },
              {
                name: 'Rohit Agarwal',
                role: 'Real Estate Investor',
                image: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&q=80&w=200',
                quote: 'Their ROI analysis and market predictions were spot-on. We\'ve seen excellent returns on our investment portfolio.',
                property: 'DLF Phase 5 Commercial',
                rating: 5
              },
              {
                name: 'Sneha Reddy',
                role: 'Interior Designer',
                image: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&q=80&w=200',
                quote: 'Working with Royale Realtors was seamless. They understood our vision and found properties that perfectly matched our requirements.',
                property: 'Panchsheel Park Residence',
                rating: 5
              },
              {
                name: 'Arjun Singh',
                role: 'Corporate CEO',
                image: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&q=80&w=200',
                quote: 'The level of discretion and personalized service is unmatched. They truly understand the needs of high-net-worth individuals.',
                property: 'Chanakyapuri Bungalow',
                rating: 5
              },
              {
                name: 'Meera Desai',
                role: 'Philanthropist',
                image: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200',
                quote: 'Their expertise in heritage properties helped us preserve a piece of Delhi\'s history while creating our dream home.',
                property: 'Prithviraj Road Heritage',
                rating: 5
              },
              {
                name: 'Karan Thakur',
                role: 'Investment Banker',
                image: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&q=80&w=200',
                quote: 'Fast, efficient, and incredibly knowledgeable. They made the entire property acquisition process stress-free.',
                property: 'Golf Course Road Villa',
                rating: 5
              },
              {
                name: 'Divya Nair',
                role: 'Fashion Designer',
                image: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?auto=format&fit=crop&q=80&w=200',
                quote: 'Their interior architecture services transformed our space into a masterpiece. Attention to detail is exceptional.',
                property: 'Jor Bagh Penthouse',
                rating: 5
              },
              {
                name: 'Ravi Iyer',
                role: 'Media Mogul',
                image: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200',
                quote: 'The team\'s network and market access are incredible. They found us properties we didn\'t even know existed.',
                property: 'Sunder Nagar Estate',
                rating: 5
              }
            ].map((testimonial, idx) => (
              <div 
                key={idx} 
                className="flex-shrink-0 w-[400px] bg-white p-10 rounded-[2.5rem] shadow-xl border border-gray-100 hover:shadow-2xl transition-all hover:scale-105"
              >
                <div className="flex items-center gap-6 mb-6">
                  <img 
                    src={testimonial.image} 
                    alt={testimonial.name}
                    className="w-20 h-20 rounded-full object-cover border-2 border-gold flex-shrink-0"
                    onError={(e) => {
                      e.currentTarget.src = 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200';
                    }}
                  />
                  <div className="flex-grow min-w-0">
                    <div className="font-serif text-xl text-luxury-black mb-1">{testimonial.name}</div>
                    <div className="text-gold text-[10px] uppercase tracking-[0.2em] font-black mb-2">{testimonial.role}</div>
                    <div className="flex gap-1">
                      {[...Array(testimonial.rating)].map((_, i) => (
                        <svg key={i} className="w-4 h-4 text-gold fill-current" viewBox="0 0 20 20">
                          <path d="M10 15l-5.878 3.09 1.123-6.545L.489 6.91l6.572-.955L10 0l2.939 5.955 6.572.955-4.756 4.635 1.123 6.545z"/>
                        </svg>
                      ))}
                    </div>
                  </div>
                </div>
                <p className="text-luxury-black/80 text-base italic leading-relaxed mb-6 font-light">"{testimonial.quote}"</p>
                <div className="text-luxury-black text-sm uppercase tracking-[0.2em] font-black border-t border-gray-100 pt-4">
                  {testimonial.property}
                </div>
              </div>
            ))}
            {/* Duplicate for seamless loop */}
            {[
              {
                name: 'Rajesh Kumar',
                role: 'Business Tycoon',
                image: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200',
                quote: 'Royale Realtors transformed our property search. Their expertise in South Delhi\'s luxury market is unmatched.',
                property: 'Greater Kailash Penthouse',
                rating: 5
              },
              {
                name: 'Priya Mehta',
                role: 'Investment Director',
                image: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=200',
                quote: 'Exceptional service and attention to detail. They found us the perfect commercial space in Gurgaon.',
                property: 'DLF Cyber City Office',
                rating: 5
              },
              {
                name: 'Amit Shah',
                role: 'Heritage Collector',
                image: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=200',
                quote: 'Their knowledge of heritage properties is remarkable. We acquired a stunning farmhouse through their guidance.',
                property: 'Chhatarpur Farmhouse',
                rating: 5
              },
              {
                name: 'Vikram Malhotra',
                role: 'Tech Entrepreneur',
                image: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&q=80&w=200',
                quote: 'The team\'s professionalism and market insights helped us make the right investment decision. Highly recommend their services.',
                property: 'Golf Links Villa',
                rating: 5
              },
              {
                name: 'Anjali Kapoor',
                role: 'Luxury Brand Executive',
                image: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=crop&q=80&w=200',
                quote: 'From initial consultation to final handover, every step was handled with utmost care. Truly a premium experience.',
                property: 'Vasant Vihar Apartment',
                rating: 5
              },
              {
                name: 'Rohit Agarwal',
                role: 'Real Estate Investor',
                image: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&q=80&w=200',
                quote: 'Their ROI analysis and market predictions were spot-on. We\'ve seen excellent returns on our investment portfolio.',
                property: 'DLF Phase 5 Commercial',
                rating: 5
              },
              {
                name: 'Sneha Reddy',
                role: 'Interior Designer',
                image: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&q=80&w=200',
                quote: 'Working with Royale Realtors was seamless. They understood our vision and found properties that perfectly matched our requirements.',
                property: 'Panchsheel Park Residence',
                rating: 5
              },
              {
                name: 'Arjun Singh',
                role: 'Corporate CEO',
                image: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&q=80&w=200',
                quote: 'The level of discretion and personalized service is unmatched. They truly understand the needs of high-net-worth individuals.',
                property: 'Chanakyapuri Bungalow',
                rating: 5
              },
              {
                name: 'Meera Desai',
                role: 'Philanthropist',
                image: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200',
                quote: 'Their expertise in heritage properties helped us preserve a piece of Delhi\'s history while creating our dream home.',
                property: 'Prithviraj Road Heritage',
                rating: 5
              },
              {
                name: 'Karan Thakur',
                role: 'Investment Banker',
                image: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&q=80&w=200',
                quote: 'Fast, efficient, and incredibly knowledgeable. They made the entire property acquisition process stress-free.',
                property: 'Golf Course Road Villa',
                rating: 5
              },
              {
                name: 'Divya Nair',
                role: 'Fashion Designer',
                image: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?auto=format&fit=crop&q=80&w=200',
                quote: 'Their interior architecture services transformed our space into a masterpiece. Attention to detail is exceptional.',
                property: 'Jor Bagh Penthouse',
                rating: 5
              },
              {
                name: 'Ravi Iyer',
                role: 'Media Mogul',
                image: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200',
                quote: 'The team\'s network and market access are incredible. They found us properties we didn\'t even know existed.',
                property: 'Sunder Nagar Estate',
                rating: 5
              }
            ].map((testimonial, idx) => (
              <div 
                key={`dup-${idx}`} 
                className="flex-shrink-0 w-[400px] bg-white p-10 rounded-[2.5rem] shadow-xl border border-gray-100 hover:shadow-2xl transition-all hover:scale-105"
              >
                <div className="flex items-center gap-6 mb-6">
                  <img 
                    src={testimonial.image} 
                    alt={testimonial.name}
                    className="w-20 h-20 rounded-full object-cover border-2 border-gold flex-shrink-0"
                    onError={(e) => {
                      e.currentTarget.src = 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200';
                    }}
                  />
                  <div className="flex-grow min-w-0">
                    <div className="font-serif text-xl text-luxury-black mb-1">{testimonial.name}</div>
                    <div className="text-gold text-[10px] uppercase tracking-[0.2em] font-black mb-2">{testimonial.role}</div>
                    <div className="flex gap-1">
                      {[...Array(testimonial.rating)].map((_, i) => (
                        <svg key={i} className="w-4 h-4 text-gold fill-current" viewBox="0 0 20 20">
                          <path d="M10 15l-5.878 3.09 1.123-6.545L.489 6.91l6.572-.955L10 0l2.939 5.955 6.572.955-4.756 4.635 1.123 6.545z"/>
                        </svg>
                      ))}
                    </div>
                  </div>
                </div>
                <p className="text-luxury-black/80 text-base italic leading-relaxed mb-6 font-light">"{testimonial.quote}"</p>
                <div className="text-luxury-black text-sm uppercase tracking-[0.2em] font-black border-t border-gray-100 pt-4">
                  {testimonial.property}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Recent Sales Section */}
      <section className="py-32 bg-luxury-black text-white">
        <div className="container mx-auto px-6">
          <div className="flex flex-col md:flex-row justify-between items-end mb-24 gap-8">
            <div className="max-w-xl">
              <span className="text-gold uppercase tracking-[0.6em] mb-6 block text-xs font-black">Recent Transactions</span>
              <h2 className="luxury-heading text-6xl text-white leading-tight">Notable Closings</h2>
            </div>
          </div>
          <div className="grid md:grid-cols-3 gap-8">
            {PROPERTIES.filter(p => p.isFeatured).slice(0, 3).map((prop) => (
              <div 
                key={prop.id}
                onClick={() => onNavigate(`detail-${prop.id}`)}
                className="bg-white/5 backdrop-blur-sm border border-gold/20 rounded-[2rem] p-8 cursor-pointer hover:bg-white/10 transition-all group"
              >
                <div className="text-gold text-[10px] uppercase tracking-[0.3em] font-black mb-4">{prop.status}</div>
                <h3 className="luxury-heading text-2xl text-white mb-4 group-hover:text-gold transition-colors">{prop.title}</h3>
                <div className="text-gold text-3xl font-serif mb-4">{prop.price}</div>
                <div className="text-white/70 text-sm uppercase tracking-[0.2em] font-black">{prop.location}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

const CategoryMosaic = ({ onNavigate, scrollY }: { onNavigate: (p: string) => void, scrollY: number }) => {
  const sectionRef = useRef<HTMLElement>(null);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (!sectionRef.current) return;
    const top = sectionRef.current.offsetTop;
    setOffset(scrollY - (top - window.innerHeight));
  }, [scrollY]);

  const currentOffset = Math.max(-200, Math.min(offset, 1000));

  return (
    <section ref={sectionRef} className="py-32 bg-luxury-white relative overflow-hidden">
      <div className="container mx-auto px-6">
        <div className="flex flex-col lg:flex-row items-start gap-12 mb-24">
          <div className="max-w-xs shrink-0">
            <h2 className="text-6xl font-serif text-luxury-black mb-6 leading-tight">
              <span className="text-gold border-[12px] border-gold/10 px-3 mr-3 italic">B</span>rowse
            </h2>
            <p className="text-luxury-black/70 text-xs uppercase tracking-[0.4em] font-black">Strategic Assets</p>
            <div className="w-24 h-0.5 bg-gold mt-8"></div>
          </div>
          
          <div className="flex-grow grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 auto-rows-[350px]">
             
             {/* Large Portrait Block - Residential */}
             <div 
              onClick={() => onNavigate('properties-residential')}
              className="relative rounded-[2.5rem] overflow-hidden group cursor-pointer lg:row-span-2 shadow-2xl transition-all duration-500 hover:shadow-gold/20"
              style={{ transform: `translateY(${currentOffset * 0.08}px)` }}
             >
                <img 
                  src="https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=800" 
                  className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-[2000ms]" 
                  alt="Luxury Residential Properties"
                  onError={(e) => {
                    e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=800';
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-luxury-black via-black/20 to-transparent"></div>
                <div className="absolute bottom-10 left-10">
                   <h3 className="text-white text-4xl font-serif mb-2 group-hover:text-gold transition-colors">Residential</h3>
                    <p className="text-white/80 text-[10px] uppercase tracking-[0.3em] font-black group-hover:tracking-[0.5em] transition-all">Exclusive Residence</p>
                </div>
                <div className="absolute top-10 right-10 bg-white/20 backdrop-blur-md px-4 py-2 rounded-full opacity-0 group-hover:opacity-100 transition-opacity">
                   <span className="text-white text-[10px] font-black uppercase">Explore</span>
                </div>
             </div>

             {/* Reverse Parallax Block - Farmhouse */}
             <div 
                onClick={() => onNavigate('properties-farmhouse')}
                className="relative rounded-[2.5rem] overflow-hidden group cursor-pointer shadow-2xl transition-all duration-500 hover:shadow-gold/20"
                style={{ transform: `translateY(${currentOffset * -0.12}px)` }}
              >
                  <img 
                    src="https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=600" 
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-[2000ms]" 
                    alt="Luxury Farmhouses and Villas"
                    onError={(e) => {
                      e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=600';
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-luxury-black via-black/20 to-transparent"></div>
                  <div className="absolute bottom-8 left-8">
                    <h3 className="text-white text-3xl font-serif mb-2 group-hover:text-gold transition-colors">Farmhouse</h3>
                    <p className="text-white/80 text-[10px] uppercase tracking-[0.3em] font-black">Heritage Sprawl</p>
                  </div>
              </div>

             {/* ROI Block - Fast Parallax */}
             <div 
              onClick={() => onNavigate('properties-roi')}
              className="relative rounded-[2.5rem] overflow-hidden group cursor-pointer lg:row-span-2 shadow-2xl transition-all duration-500 hover:shadow-gold/20"
              style={{ transform: `translateY(${currentOffset * 0.15}px)` }}
             >
                <img 
                  src="https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&q=80&w=800" 
                  className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-[2000ms]" 
                  alt="High ROI Investment Properties"
                  onError={(e) => {
                    e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=800';
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-luxury-black via-black/20 to-transparent"></div>
                <div className="absolute bottom-10 left-10">
                   <h3 className="text-white text-4xl font-serif mb-2 group-hover:text-gold transition-colors">ROI Assets</h3>
                   <p className="text-white/80 text-[10px] uppercase tracking-[0.3em] font-black">High Yield Portfolios</p>
                </div>
             </div>

             {/* Commercial Block - Subtle Drift */}
             <div 
                onClick={() => onNavigate('properties-commercial')}
                className="relative rounded-[2.5rem] overflow-hidden group cursor-pointer shadow-2xl transition-all duration-500 hover:shadow-gold/20"
                style={{ transform: `translateY(${currentOffset * -0.05}px)` }}
              >
                  <img 
                    src="https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=600" 
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-[2000ms]" 
                    alt="Premium Commercial Properties"
                    onError={(e) => {
                      e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=600';
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-luxury-black via-black/20 to-transparent"></div>
                  <div className="absolute bottom-8 left-8">
                    <h3 className="text-white text-3xl font-serif mb-2 group-hover:text-gold transition-colors">Commercial</h3>
                    <p className="text-white/80 text-[10px] uppercase tracking-[0.3em] font-black">Strategic Footprints</p>
                  </div>
              </div>
          </div>
        </div>
      </div>
    </section>
  );
};

// Comprehensive Filter Sidebar Component
const FilterSidebar = ({ filters, setFilters, onClearAll }: any) => {
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    budget: true,
    area: true,
    localities: true,
    country: true,
    city: true,
    type: true,
    bedrooms: true,
    bathrooms: true,
    amenities: true,
    furnishing: true,
    construction: false,
    rera: false,
    photos: false,
    verified: false
  });

  const toggleSection = (section: string) => {
    setExpandedSections(prev => ({ ...prev, [section]: !prev[section] }));
  };

  const uniqueLocalities = Array.from(new Set(GLOBAL_LOCATIONS_DATA.map(loc => loc.locality)));
  const uniqueCountries = Array.from(new Set(GLOBAL_LOCATIONS_DATA.map(loc => loc.country)));
  const uniqueAmenities = Array.from(new Set(PROPERTIES.flatMap(p => p.amenities)));
  
  // Filter cities based on selected countries
  const filteredCities = filters.countries?.length > 0
    ? Array.from(new Set(GLOBAL_LOCATIONS_DATA
        .filter(loc => filters.countries.includes(loc.country))
        .map(loc => loc.city)))
    : Array.from(new Set(GLOBAL_LOCATIONS_DATA.map(loc => loc.city)));
  
  // Filter localities based on selected countries and cities
  const filteredLocalities = (() => {
    let filtered = GLOBAL_LOCATIONS_DATA;
    if (filters.countries?.length > 0) {
      filtered = filtered.filter(loc => filters.countries.includes(loc.country));
    }
    if (filters.cities?.length > 0) {
      filtered = filtered.filter(loc => filters.cities.includes(loc.city));
    }
    return Array.from(new Set(filtered.map(loc => loc.locality)));
  })();
  
  // Generate ratings for localities (consistent)
  const getLocalityRating = (locality: string) => {
    const hash = locality.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return (4.0 + (hash % 10) / 10).toFixed(1);
  };

  return (
    <div className="bg-white rounded-2xl shadow-lg border border-gray-100 p-6 sticky top-24 max-h-[calc(100vh-8rem)] overflow-y-auto filter-sidebar">
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-200">
        <h3 className="text-xl font-serif text-luxury-black font-semibold">Filters</h3>
        <button 
          onClick={onClearAll}
          className="text-gold text-sm font-black uppercase tracking-wider hover:text-luxury-black transition-colors"
        >
          CLEAR ALL
        </button>
      </div>

      {/* Budget Filter */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('budget')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>Budget</span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.budget ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.budget && (
          <div className="grid grid-cols-2 gap-3">
            <select 
              value={filters.minPrice || ''}
              onChange={(e) => setFilters({...filters, minPrice: e.target.value})}
              className="w-full bg-gray-50 border border-gray-300 rounded-lg px-4 py-2.5 text-sm text-luxury-black outline-none focus:border-gold focus:ring-1 focus:ring-gold cursor-pointer appearance-none"
            >
              <option value="">No min</option>
              <option value="1000000">$1M</option>
              <option value="2000000">$2M</option>
              <option value="5000000">$5M</option>
              <option value="10000000">$10M</option>
              <option value="20000000">$20M</option>
              <option value="50000000">$50M</option>
            </select>
            <select 
              value={filters.maxPrice || ''}
              onChange={(e) => setFilters({...filters, maxPrice: e.target.value})}
              className="w-full bg-gray-50 border border-gray-300 rounded-lg px-4 py-2.5 text-sm text-luxury-black outline-none focus:border-gold focus:ring-1 focus:ring-gold cursor-pointer appearance-none"
            >
              <option value="">No max</option>
              <option value="5000000">$5M</option>
              <option value="10000000">$10M</option>
              <option value="20000000">$20M</option>
              <option value="50000000">$50M</option>
              <option value="100000000">$100M+</option>
            </select>
          </div>
        )}
      </div>

      {/* Area Filter */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('area')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>Area <span className="text-gray-500 text-xs font-normal">sq.ft</span></span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.area ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.area && (
          <div className="grid grid-cols-2 gap-3">
            <select 
              value={filters.minArea || ''}
              onChange={(e) => setFilters({...filters, minArea: e.target.value})}
              className="w-full bg-gray-50 border border-gray-300 rounded-lg px-4 py-2.5 text-sm text-luxury-black outline-none focus:border-gold focus:ring-1 focus:ring-gold cursor-pointer appearance-none"
            >
              <option value="">No min</option>
              <option value="500">500</option>
              <option value="1000">1,000</option>
              <option value="2000">2,000</option>
              <option value="5000">5,000</option>
              <option value="10000">10,000</option>
              <option value="20000">20,000</option>
            </select>
            <select 
              value={filters.maxArea || ''}
              onChange={(e) => setFilters({...filters, maxArea: e.target.value})}
              className="w-full bg-gray-50 border border-gray-300 rounded-lg px-4 py-2.5 text-sm text-luxury-black outline-none focus:border-gold focus:ring-1 focus:ring-gold cursor-pointer appearance-none"
            >
              <option value="">No max</option>
              <option value="2000">2,000</option>
              <option value="5000">5,000</option>
              <option value="10000">10,000</option>
              <option value="20000">20,000</option>
              <option value="50000">50,000</option>
              <option value="100000">100,000+</option>
            </select>
          </div>
        )}
      </div>

      {/* Country Filter */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('country')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>Country</span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.country ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.country && (
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {uniqueCountries.map((country, idx) => (
              <label key={idx} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-2 rounded">
                <input 
                  type="checkbox"
                  checked={filters.countries?.includes(country) || false}
                  onChange={(e) => {
                    const current = filters.countries || [];
                    let newCountries: string[];
                    if (e.target.checked) {
                      newCountries = [...current, country];
                    } else {
                      newCountries = current.filter((c: string) => c !== country);
                      // Clear cities when country is unchecked
                      setFilters({...filters, countries: newCountries, cities: []});
                      return;
                    }
                    setFilters({...filters, countries: newCountries});
                  }}
                  className="w-4 h-4 text-luxury-black focus:ring-gold rounded border-2 border-luxury-black shadow-sm cursor-pointer accent-luxury-black"
                  style={{ accentColor: '#0C0C0C' }}
                />
                <span className="text-sm text-luxury-black">{country}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* City Filter */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('city')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>City</span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.city ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.city && (
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {filteredCities.length > 0 ? (
              filteredCities.map((city, idx) => (
                <label key={idx} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-2 rounded">
                  <input 
                    type="checkbox"
                    checked={filters.cities?.includes(city) || false}
                    onChange={(e) => {
                      const current = filters.cities || [];
                      let newCities: string[];
                      if (e.target.checked) {
                        newCities = [...current, city];
                      } else {
                        newCities = current.filter((c: string) => c !== city);
                        // Clear localities when city is unchecked
                        setFilters({...filters, cities: newCities, localities: []});
                        return;
                      }
                      setFilters({...filters, cities: newCities});
                    }}
                    className="w-4 h-4 text-luxury-black focus:ring-gold rounded border-2 border-luxury-black shadow-sm cursor-pointer accent-luxury-black"
                    style={{ accentColor: '#0C0C0C' }}
                  />
                  <span className="text-sm text-luxury-black">{city}</span>
                </label>
              ))
            ) : (
              <p className="text-sm text-gray-500 italic">Select a country first</p>
            )}
          </div>
        )}
      </div>

      {/* Localities Filter */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('localities')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>Localities</span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.localities ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.localities && (
          <div className="space-y-1 max-h-64 overflow-y-auto pr-2">
            {filteredLocalities.length > 0 ? (
              filteredLocalities.map((locality, idx) => (
                <label key={idx} className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 p-2 rounded transition-colors">
                  <input 
                    type="checkbox"
                    checked={filters.localities?.includes(locality) || false}
                    onChange={(e) => {
                      const current = filters.localities || [];
                      if (e.target.checked) {
                        setFilters({...filters, localities: [...current, locality]});
                      } else {
                        setFilters({...filters, localities: current.filter((l: string) => l !== locality)});
                      }
                    }}
                    className="w-4 h-4 text-luxury-black focus:ring-gold rounded border-2 border-luxury-black shadow-sm cursor-pointer accent-luxury-black"
                    style={{ accentColor: '#0C0C0C' }}
                  />
                  <span className="text-sm text-luxury-black flex-grow">{locality}</span>
                  <span className="text-xs text-gray-500">{getLocalityRating(locality)} ★</span>
                </label>
              ))
            ) : (
              <p className="text-sm text-gray-500 italic">Select a country or city first</p>
            )}
            <button 
              onClick={() => {}}
              className="text-gold text-sm font-medium mt-3 flex items-center gap-2 hover:text-luxury-black transition-colors w-full justify-center py-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              More Localities
            </button>
          </div>
        )}
      </div>

      {/* Type of Property */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('type')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>Type of Property</span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.type ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.type && (
          <div className="flex flex-wrap gap-2">
            {Object.values(PropertyType).map((type) => (
              <button
                key={type}
                onClick={(e) => {
                  e.preventDefault();
                  setFilters({...filters, type: filters.type === type ? '' : type});
                }}
                className={`px-4 py-2 rounded-full text-sm border-2 transition-all ${
                  filters.type === type 
                    ? 'bg-gold text-luxury-black border-gold font-medium' 
                    : 'bg-white text-luxury-black border-gray-300 hover:border-gold'
                }`}
              >
                + {type}
              </button>
            ))}
            <button 
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="text-gold text-sm font-medium hover:text-luxury-black transition-colors"
            >
              + 1 more
            </button>
          </div>
        )}
      </div>

      {/* No. of Bedrooms */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('bedrooms')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>No. of Bedrooms</span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.bedrooms ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.bedrooms && (
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5, 6].map((beds) => (
              <button
                key={beds}
                onClick={(e) => {
                  e.preventDefault();
                  const current = filters.bedrooms || [];
                  if (current.includes(beds)) {
                    setFilters({...filters, bedrooms: current.filter((b: number) => b !== beds)});
                  } else {
                    setFilters({...filters, bedrooms: [...current, beds]});
                  }
                }}
                className={`px-4 py-2 rounded-full text-sm border-2 transition-all ${
                  filters.bedrooms?.includes(beds)
                    ? 'bg-gold text-luxury-black border-gold font-medium' 
                    : 'bg-white text-luxury-black border-gray-300 hover:border-gold'
                }`}
              >
                + {beds === 1 ? '1 RK/1 BHK' : `${beds} BHK`}
              </button>
            ))}
            <button 
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="text-gold text-sm font-medium hover:text-luxury-black transition-colors"
            >
              + 5 more
            </button>
          </div>
        )}
      </div>

      {/* No. of Bathrooms */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('bathrooms')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>No. of Bathrooms</span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.bathrooms ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.bathrooms && (
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5, 6].map((baths) => (
              <button
                key={baths}
                onClick={(e) => {
                  e.preventDefault();
                  const current = filters.bathrooms || [];
                  if (current.includes(baths)) {
                    setFilters({...filters, bathrooms: current.filter((b: number) => b !== baths)});
                  } else {
                    setFilters({...filters, bathrooms: [...current, baths]});
                  }
                }}
                className={`px-4 py-2 rounded-full text-sm border-2 transition-all ${
                  filters.bathrooms?.includes(baths)
                    ? 'bg-gold text-luxury-black border-gold font-medium' 
                    : 'bg-white text-luxury-black border-gray-300 hover:border-gold'
                }`}
              >
                + {baths} {baths === 1 ? 'Bathroom' : 'Bathrooms'}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Amenities */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <button 
            onClick={() => toggleSection('amenities')}
            className="flex items-center justify-between flex-1 text-luxury-black font-semibold hover:text-gold transition-colors"
          >
            <span>Amenities</span>
            <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.amenities ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {filters.amenities?.length > 0 && (
            <button 
              onClick={(e) => {
                e.preventDefault();
                setFilters({...filters, amenities: []});
              }}
              className="text-gold text-xs font-medium ml-2 hover:text-luxury-black transition-colors"
            >
              Clear
            </button>
          )}
        </div>
        {expandedSections.amenities && (
          <div className="flex flex-wrap gap-2">
            {uniqueAmenities.slice(0, 15).map((amenity) => (
              <button
                key={amenity}
                onClick={(e) => {
                  e.preventDefault();
                  const current = filters.amenities || [];
                  if (current.includes(amenity)) {
                    setFilters({...filters, amenities: current.filter((a: string) => a !== amenity)});
                  } else {
                    setFilters({...filters, amenities: [...current, amenity]});
                  }
                }}
                className={`px-4 py-2 rounded-full text-sm border-2 transition-all ${
                  filters.amenities?.includes(amenity)
                    ? 'bg-gold text-luxury-black border-gold font-medium' 
                    : 'bg-white text-luxury-black border-gray-300 hover:border-gold'
                }`}
              >
                + {amenity}
              </button>
            ))}
            {uniqueAmenities.length > 15 && (
              <button 
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                className="text-gold text-sm font-medium hover:text-luxury-black transition-colors"
              >
                + {uniqueAmenities.length - 15} more
              </button>
            )}
          </div>
        )}
      </div>

      {/* Furnishing Status */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('furnishing')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>Furnishing Status</span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.furnishing ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.furnishing && (
          <div className="flex flex-wrap gap-2">
            {['Furnished', 'Semi-Furnished', 'Unfurnished'].map((status) => (
              <button
                key={status}
                onClick={(e) => {
                  e.preventDefault();
                  const current = filters.furnishingStatus || [];
                  if (current.includes(status)) {
                    setFilters({...filters, furnishingStatus: current.filter((s: string) => s !== status)});
                  } else {
                    setFilters({...filters, furnishingStatus: [...current, status]});
                  }
                }}
                className={`px-4 py-2 rounded-full text-sm border-2 transition-all ${
                  filters.furnishingStatus?.includes(status)
                    ? 'bg-gold text-luxury-black border-gold font-medium' 
                    : 'bg-white text-luxury-black border-gray-300 hover:border-gold'
                }`}
              >
                + {status}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Construction Status */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('construction')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>Construction Status</span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.construction ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.construction && (
          <div className="flex flex-wrap gap-2">
            {['Ready to Move', 'Under Construction', 'New Launch', 'Resale'].map((status) => (
              <button
                key={status}
                onClick={(e) => {
                  e.preventDefault();
                  const current = filters.constructionStatus || [];
                  if (current.includes(status)) {
                    setFilters({...filters, constructionStatus: current.filter((s: string) => s !== status)});
                  } else {
                    setFilters({...filters, constructionStatus: [...current, status]});
                  }
                }}
                className={`px-4 py-2 rounded-full text-sm border-2 transition-all ${
                  filters.constructionStatus?.includes(status)
                    ? 'bg-gold text-luxury-black border-gold font-medium' 
                    : 'bg-white text-luxury-black border-gray-300 hover:border-gold'
                }`}
              >
                + {status}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* RERA Approved */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <button 
          onClick={() => toggleSection('rera')}
          className="w-full flex items-center justify-between text-luxury-black font-semibold mb-3 hover:text-gold transition-colors"
        >
          <span>RERA Approved</span>
          <svg className={`w-4 h-4 transition-transform duration-200 ${expandedSections.rera ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
        {expandedSections.rera && (
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-2 rounded transition-colors">
              <input 
                type="checkbox"
                checked={filters.reraApproved || false}
                onChange={(e) => setFilters({...filters, reraApproved: e.target.checked})}
                className="w-4 h-4 text-luxury-black focus:ring-gold rounded border-2 border-luxury-black shadow-sm cursor-pointer accent-luxury-black"
                style={{ accentColor: '#0C0C0C' }}
              />
              <span className="text-sm text-luxury-black">RERA approved properties</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-2 rounded transition-colors">
              <input 
                type="checkbox"
                checked={filters.reraRegistered || false}
                onChange={(e) => setFilters({...filters, reraRegistered: e.target.checked})}
                className="w-4 h-4 text-luxury-black focus:ring-gold rounded border-2 border-luxury-black shadow-sm cursor-pointer accent-luxury-black"
                style={{ accentColor: '#0C0C0C' }}
              />
              <span className="text-sm text-luxury-black">RERA registered dealers</span>
            </label>
          </div>
        )}
      </div>

      {/* Properties with Photos */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <div className="flex items-center justify-between">
          <span className="text-luxury-black font-semibold">Properties with photos</span>
          <label className="relative inline-flex items-center cursor-pointer">
            <input 
              type="checkbox"
              checked={filters.hasPhotos || false}
              onChange={(e) => setFilters({...filters, hasPhotos: e.target.checked})}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-gold rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-gold"></div>
          </label>
        </div>
      </div>

      {/* Properties with Videos */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <div className="flex items-center justify-between">
          <span className="text-luxury-black font-semibold">Properties with videos</span>
          <label className="relative inline-flex items-center cursor-pointer">
            <input 
              type="checkbox"
              checked={filters.hasVideos || false}
              onChange={(e) => setFilters({...filters, hasVideos: e.target.checked})}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-gold rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-gold"></div>
          </label>
        </div>
      </div>

      {/* Hide Already Seen */}
      <div className="border-b border-gray-200 pb-4 mb-4">
        <div className="flex items-center justify-between">
          <span className="text-luxury-black font-semibold">Hide already seen</span>
          <label className="relative inline-flex items-center cursor-pointer">
            <input 
              type="checkbox"
              checked={filters.hideSeen || false}
              onChange={(e) => setFilters({...filters, hideSeen: e.target.checked})}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-gold rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-gold"></div>
          </label>
        </div>
      </div>

      {/* Verified Properties */}
      <div className="pb-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <span className="text-luxury-black font-semibold">Verified properties</span>
            <span className="bg-green-500 text-white text-xs px-2 py-0.5 rounded flex items-center gap-1">
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
              Verified
            </span>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input 
              type="checkbox"
              checked={filters.verified || false}
              onChange={(e) => setFilters({...filters, verified: e.target.checked})}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-gold rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-gold"></div>
          </label>
        </div>
        <p className="text-xs text-gray-500">by Royale Realtors verification team</p>
      </div>
    </div>
  );
};

const PropertiesPage = ({ onNavigate, filterType, compareList, onCompareToggle }: any) => {
  const [filters, setFilters] = useState({ 
    type: filterType || '', 
    status: '', 
    location: '',
    minPrice: '',
    maxPrice: '',
    minArea: '',
    maxArea: '',
    countries: [] as string[],
    cities: [] as string[],
    localities: [] as string[],
    bedrooms: [] as number[],
    bathrooms: [] as number[],
    amenities: [] as string[],
    furnishingStatus: [] as string[],
    constructionStatus: [] as string[],
    reraApproved: false,
    reraRegistered: false,
    hasPhotos: false,
    hasVideos: false,
    verified: false,
    hideSeen: false
  });
  const [searchTerm, setSearchTerm] = useState('');

  const filtered = useMemo(() => {
    return PROPERTIES.filter(p => {
      const matchType = !filters.type || p.type.toLowerCase().includes(filters.type.toLowerCase());
      const matchStatus = !filters.status || p.status === filters.status;
      const matchLoc = !filters.location || p.location.includes(filters.location);
      const matchSearch = !searchTerm || p.title.toLowerCase().includes(searchTerm.toLowerCase()) || p.description.toLowerCase().includes(searchTerm.toLowerCase());
      
      // Area filter
      const matchArea = (!filters.minArea || p.areaSqFt >= parseInt(filters.minArea)) && 
                       (!filters.maxArea || p.areaSqFt <= parseInt(filters.maxArea));
      
      // Countries filter
      const matchCountries = !filters.countries?.length || filters.countries.includes(p.country);
      
      // Cities filter
      const matchCities = !filters.cities?.length || filters.cities.includes(p.city);
      
      // Localities filter
      const matchLocalities = !filters.localities?.length || filters.localities.some((loc: string) => p.location.includes(loc));
      
      // Bedrooms filter
      const matchBedrooms = !filters.bedrooms?.length || (p.bedrooms && filters.bedrooms.includes(p.bedrooms));
      
      // Bathrooms filter
      const matchBathrooms = !filters.bathrooms?.length || (p.bathrooms && filters.bathrooms.includes(p.bathrooms));
      
      // Amenities filter
      const matchAmenities = !filters.amenities?.length || filters.amenities.every((amenity: string) => p.amenities.includes(amenity));
      
      // Furnishing status
      const matchFurnishing = !filters.furnishingStatus?.length || (p.furnishingStatus && filters.furnishingStatus.includes(p.furnishingStatus));
      
      // RERA
      const matchRERA = !filters.reraApproved || p.reraApproved === true;
      
      // Photos/Videos
      const matchPhotos = !filters.hasPhotos || p.hasPhotos === true;
      const matchVideos = !filters.hasVideos || p.hasVideos === true;
      
      // Verified
      const matchVerified = !filters.verified || p.verified === true;
      
      return matchType && matchStatus && matchLoc && matchSearch && matchArea && 
             matchCountries && matchCities && matchLocalities && matchBedrooms && matchBathrooms && 
             matchAmenities && matchFurnishing && matchRERA && matchPhotos && matchVideos && matchVerified;
    });
  }, [filters, searchTerm]);

  const clearAllFilters = () => {
    setFilters({ 
      type: filterType || '', 
      status: '', 
      location: '',
      minPrice: '',
      maxPrice: '',
      minArea: '',
      maxArea: '',
      countries: [],
      cities: [],
      localities: [],
      bedrooms: [],
      bathrooms: [],
      amenities: [],
      furnishingStatus: [],
      constructionStatus: [],
      reraApproved: false,
      reraRegistered: false,
      hasPhotos: false,
      hasVideos: false,
      verified: false,
      hideSeen: false
    });
    setSearchTerm('');
  };

  return (
    <div className="bg-luxury-white min-h-screen overflow-visible">
      {/* Hero Section */}
      <section className="bg-luxury-black py-32 text-center relative overflow-hidden">
        <div className="container mx-auto px-6 relative z-10">
          <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Collection</span>
          <h1 className="luxury-heading text-7xl md:text-8xl text-white mb-6">{filters.type || 'All'} Assets</h1>
          <p className="text-white/80 text-lg font-sans mt-4 italic font-light">Browsing {filtered.length} exclusive listings</p>
        </div>
      </section>

      {/* Search and Filter Section */}
      <section className="py-16 bg-white border-b border-gray-100 relative z-40 shadow-sm">
        <div className="container mx-auto px-6">
          <div className="bg-luxury-white p-8 md:p-12 rounded-[2.5rem] shadow-2xl border border-gray-100 mb-8">
            <div className="grid md:grid-cols-3 gap-8 items-end">
              {/* Global Search */}
              <div className="md:col-span-1">
                <label className="text-gold text-[10px] uppercase tracking-[0.3em] font-black mb-4 block">Global Search</label>
                <div className="relative">
                  <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-luxury-black/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  <input 
                    type="text" 
                    value={searchTerm} 
                    onChange={(e) => setSearchTerm(e.target.value)} 
                    placeholder="Search by title, features, keywords..." 
                    className="w-full bg-luxury-white border-2 border-gray-200 rounded-2xl py-4 pl-12 pr-6 text-base font-sans text-luxury-black placeholder:text-luxury-black/40 focus:border-gold focus:ring-2 focus:ring-gold/20 outline-none transition-all"
                  />
          </div>
              </div>

              {/* Category Filter */}
              <div className="md:col-span-1">
                <label className="text-gold text-[10px] uppercase tracking-[0.3em] font-black mb-4 block">Category</label>
                <div className="relative">
                  <select 
                    value={filters.type} 
                    onChange={(e) => setFilters({...filters, type: e.target.value})} 
                    className="w-full bg-luxury-white border-2 border-gray-200 rounded-2xl py-4 px-6 text-base font-sans text-luxury-black focus:border-gold focus:ring-2 focus:ring-gold/20 outline-none transition-all appearance-none cursor-pointer"
                  >
              <option value="">All Types</option>
              {Object.values(PropertyType).map(t => <option key={t} value={t}>{t}</option>)}
            </select>
                  <svg className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-luxury-black/40 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                  </svg>
          </div>
              </div>

              {/* Status Filter */}
              <div className="md:col-span-1">
                <label className="text-gold text-[10px] uppercase tracking-[0.3em] font-black mb-4 block">Status</label>
                <div className="relative">
                  <select 
                    value={filters.status} 
                    onChange={(e) => setFilters({...filters, status: e.target.value})} 
                    className="w-full bg-luxury-white border-2 border-gray-200 rounded-2xl py-4 px-6 text-base font-sans text-luxury-black focus:border-gold focus:ring-2 focus:ring-gold/20 outline-none transition-all appearance-none cursor-pointer"
                  >
              <option value="">Any Status</option>
              {Object.values(PropertyStatus).map(s => <option key={s} value={s}>{s}</option>)}
            </select>
                  <svg className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-luxury-black/40 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
          </div>
        </div>

            {/* Active Filters Display */}
            {(filters.type || filters.status || searchTerm) && (
              <div className="mt-6 pt-6 border-t border-gray-100 flex flex-wrap gap-3 items-center">
                <span className="text-luxury-black/60 text-sm font-sans">Active filters:</span>
                {searchTerm && (
                  <span className="bg-gold/10 text-gold px-4 py-2 rounded-full text-xs font-black uppercase tracking-wider flex items-center gap-2">
                    Search: "{searchTerm}"
                    <button onClick={() => setSearchTerm('')} className="hover:text-luxury-black transition-colors">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </span>
                )}
                {filters.type && (
                  <span className="bg-gold/10 text-gold px-4 py-2 rounded-full text-xs font-black uppercase tracking-wider flex items-center gap-2">
                    {filters.type}
                    <button onClick={() => setFilters({...filters, type: ''})} className="hover:text-luxury-black transition-colors">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </span>
                )}
                {filters.status && (
                  <span className="bg-gold/10 text-gold px-4 py-2 rounded-full text-xs font-black uppercase tracking-wider flex items-center gap-2">
                    {filters.status}
                    <button onClick={() => setFilters({...filters, status: ''})} className="hover:text-luxury-black transition-colors">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </span>
                )}
                <button 
                  onClick={() => {
                    setFilters({ type: '', status: '', location: '' });
                    setSearchTerm('');
                  }}
                  className="text-luxury-black/60 hover:text-luxury-black text-sm font-sans underline transition-colors"
                >
                  Clear all
                </button>
        </div>
            )}
      </div>
        </div>
      </section>

      {/* Properties Grid with Sidebar */}
      <section className="py-16 bg-luxury-white">
        <div className="container mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            {/* Filter Sidebar */}
            <div className="lg:col-span-1">
              <FilterSidebar filters={filters} setFilters={setFilters} onClearAll={clearAllFilters} />
            </div>
            
            {/* Properties Grid */}
            <div className="lg:col-span-3">
              {filtered.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
                  {filtered.map(p => (
                    <PropertyCard 
                      key={p.id} 
                      property={p} 
                      isComparing={compareList.includes(p.id)} 
                      onCompareToggle={onCompareToggle} 
                      onClick={() => onNavigate(`detail-${p.id}`)} 
                    />
                  ))}
                </div>
              ) : (
                <div className="text-center py-24">
                  <div className="max-w-md mx-auto">
                    <svg className="w-24 h-24 text-luxury-black/20 mx-auto mb-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <h3 className="luxury-heading text-3xl text-luxury-black mb-4">No Properties Found</h3>
                    <p className="text-luxury-black/70 text-lg mb-8 font-light">Try adjusting your search criteria or filters</p>
                    <button 
                      onClick={clearAllFilters}
                      className="bg-luxury-black text-gold px-8 py-4 rounded-full font-black text-[11px] uppercase tracking-[0.3em] hover:bg-gold hover:text-luxury-black transition-all"
                    >
                      Clear Filters
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

const ServicesPage = ({ subroute, onNavigate }: { subroute?: string, onNavigate?: (page: string) => void }) => {
  const serviceDetails: Record<string, {
    title: string;
    desc: string;
    icon: string;
    fullDescription: string;
    features: string[];
    process: string[];
    benefits: string[];
  }> = {
    'buy': { 
      title: 'Bespoke Acquisition', 
      desc: 'Personalized sourcing of off-market mansions and heritage bungalows.', 
      icon: 'B',
      fullDescription: 'Our bespoke acquisition service is designed for discerning clients seeking exclusive properties that are rarely available on the open market. We leverage our extensive network and deep market knowledge to identify and secure heritage bungalows, luxury penthouses, and off-market properties that match your exact specifications.',
      features: ['Off-Market Property Access', 'Heritage Property Expertise', 'Due Diligence & Verification', 'Negotiation Excellence', 'Legal Documentation Support'],
      process: ['Initial Consultation', 'Property Sourcing & Curation', 'Site Visits & Evaluation', 'Due Diligence', 'Negotiation & Closing'],
      benefits: ['Access to Exclusive Inventory', 'Expert Market Valuation', 'Seamless Transaction Process', 'Post-Purchase Support']
    },
    'rent': { 
      title: 'Strategic Leasing', 
      desc: 'Securing premium corporate and residential footprints for global entities.', 
      icon: 'L',
      fullDescription: 'Whether you\'re a multinational corporation seeking premium office space or an individual looking for a luxury residence, our strategic leasing service ensures you secure the perfect space. We understand the nuances of commercial and residential leasing in Delhi NCR\'s premium markets.',
      features: ['Corporate Leasing Solutions', 'Luxury Residential Rentals', 'Lease Negotiation', 'Property Management', 'Renewal & Exit Strategies'],
      process: ['Requirement Analysis', 'Property Shortlisting', 'Site Inspections', 'Lease Negotiation', 'Documentation & Handover'],
      benefits: ['Best Market Rates', 'Favorable Lease Terms', 'Quick Turnaround', 'Ongoing Support']
    },
    'interior': { 
      title: 'Interior Architecture', 
      desc: 'Crafting sanctuary spaces with world-class design and craftsmanship.', 
      icon: 'I',
      fullDescription: 'Transform your property into a masterpiece of luxury living. Our interior architecture service combines aesthetic excellence with functional design, creating spaces that reflect your personal style while maximizing comfort and value.',
      features: ['Custom Design Solutions', 'Luxury Material Sourcing', 'International Design Standards', 'Project Management', 'Quality Assurance'],
      process: ['Design Consultation', 'Concept Development', 'Material Selection', 'Execution & Supervision', 'Final Handover'],
      benefits: ['Unique Design Identity', 'Premium Quality Finish', 'Timely Project Delivery', 'Value Enhancement']
    },
    'turnkey': { 
      title: 'Turnkey Handover', 
      desc: 'From plot acquisition to structural completion and bespoke styling.', 
      icon: 'T',
      fullDescription: 'Our turnkey service offers a complete solution from land acquisition to final handover. We manage every aspect of your project, ensuring seamless execution and timely delivery of your dream property.',
      features: ['Land Acquisition', 'Architectural Planning', 'Construction Management', 'Interior Design', 'Complete Handover'],
      process: ['Site Selection', 'Design & Approvals', 'Construction Phase', 'Interior Fit-Out', 'Final Inspection & Handover'],
      benefits: ['Single Point of Contact', 'End-to-End Management', 'Quality Guaranteed', 'Stress-Free Experience']
    },
    'collaborations': { 
      title: 'Joint Collaborations', 
      desc: 'Strategic partnerships for redevelopment of prime South Delhi plots.', 
      icon: 'C',
      fullDescription: 'Partner with us for strategic redevelopment projects in prime South Delhi locations. We facilitate joint ventures and collaborations for transforming heritage properties and prime plots into modern luxury developments.',
      features: ['Partnership Structuring', 'Redevelopment Planning', 'Legal Framework', 'Project Execution', 'Profit Sharing Models'],
      process: ['Partnership Discussion', 'Feasibility Analysis', 'Agreement Structuring', 'Project Execution', 'Distribution & Handover'],
      benefits: ['Shared Risk & Reward', 'Expert Project Management', 'Prime Location Access', 'Maximized Returns']
    },
    'commercial-consulting': { 
      title: 'Asset Consulting', 
      desc: 'Data-driven commercial portfolio management and yield analysis.', 
      icon: 'A',
      fullDescription: 'Make informed investment decisions with our comprehensive asset consulting services. We provide data-driven analysis, market insights, and strategic recommendations for building and managing commercial real estate portfolios.',
      features: ['Market Analysis', 'ROI Calculations', 'Portfolio Optimization', 'Risk Assessment', 'Investment Strategy'],
      process: ['Portfolio Review', 'Market Research', 'Financial Analysis', 'Strategy Development', 'Implementation Support'],
      benefits: ['Informed Decision Making', 'Optimized Returns', 'Risk Mitigation', 'Portfolio Growth']
    },
  };

  const current = serviceDetails[subroute || 'buy'] || serviceDetails['buy'];
  const isDetailView = !!subroute;

  return (
    <div className="animate-in fade-in duration-700 bg-luxury-white min-h-screen">
      {/* Hero Section */}
      <section className={`bg-luxury-black py-40 text-center relative overflow-hidden ${isDetailView ? '' : 'mb-32'}`}>
        <div className="container mx-auto px-6 relative z-10">
          <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Bespoke Services</span>
          <h1 className="luxury-heading text-8xl text-white mb-8">{isDetailView ? current.title : 'Our Services'}</h1>
          {isDetailView ? (
            <p className="text-white/90 text-xl max-w-3xl mx-auto leading-relaxed font-light font-sans italic">"{current.desc}"</p>
          ) : (
            <p className="text-white/90 text-xl max-w-3xl mx-auto leading-relaxed font-light font-sans italic">Comprehensive real estate solutions tailored to your needs</p>
          )}
        </div>
      </section>

      {isDetailView ? (
        <>
          {/* Service Detail Content */}
          <section className="py-32 bg-white">
      <div className="container mx-auto px-6">
        <div className="grid lg:grid-cols-2 gap-24 items-center mb-32">
          <div>
                  <span className="text-gold uppercase tracking-[0.6em] text-[11px] font-black mb-8 block">Service Overview</span>
                  <h2 className="luxury-heading text-5xl text-luxury-black mb-8 leading-tight">About {current.title}</h2>
                  <p className="text-luxury-black/80 text-lg leading-relaxed font-light mb-8">{current.fullDescription}</p>
                  <button 
                    onClick={() => onNavigate && onNavigate('contact')}
                    className="bg-luxury-black text-gold px-12 py-5 rounded-full font-black text-[11px] uppercase tracking-[0.4em] shadow-2xl hover:bg-gold hover:text-luxury-black transition-all"
                  >
                    Request Private Consultation
                  </button>
          </div>
          <div className="relative">
                  <img 
                    src="https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=1200" 
                    className="w-full h-[600px] object-cover rounded-[3rem] shadow-2xl" 
                    alt={current.title}
                    onError={(e) => {
                      e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200';
                    }}
                  />
            <div className="absolute -bottom-10 -left-10 w-24 h-24 bg-gold text-luxury-black font-serif text-5xl flex items-center justify-center rounded-[2rem] shadow-2xl">{current.icon}</div>
          </div>
        </div>
            </div>
          </section>

          {/* Features Section */}
          <section className="py-32 bg-luxury-white">
            <div className="container mx-auto px-6">
              <div className="text-center mb-20">
                <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">What We Offer</span>
                <h2 className="luxury-heading text-6xl text-luxury-black mb-6">Key Features</h2>
              </div>
              <div className="grid md:grid-cols-5 gap-8">
                {current.features.map((feature, idx) => (
                  <div key={idx} className="bg-white p-8 rounded-[2rem] shadow-lg border border-gray-100 text-center hover:border-gold transition-all">
                    <div className="w-16 h-16 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-6">
                      <span className="text-gold text-2xl font-serif">{idx + 1}</span>
                    </div>
                    <h3 className="text-luxury-black font-serif text-lg">{feature}</h3>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Process Section */}
          <section className="py-32 bg-white">
            <div className="container mx-auto px-6">
              <div className="text-center mb-20">
                <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Our Process</span>
                <h2 className="luxury-heading text-6xl text-luxury-black mb-6">How We Work</h2>
              </div>
              <div className="max-w-4xl mx-auto space-y-8">
                {current.process.map((step, idx) => (
                  <div key={idx} className="flex gap-8 items-start">
                    <div className="flex-shrink-0 w-16 h-16 bg-gold text-luxury-black font-serif text-2xl rounded-full flex items-center justify-center">
                      {idx + 1}
                    </div>
                    <div className="flex-grow">
                      <h3 className="luxury-heading text-2xl text-luxury-black mb-2">{step}</h3>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Benefits Section */}
          <section className="py-32 bg-luxury-black text-white">
            <div className="container mx-auto px-6">
              <div className="text-center mb-20">
                <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Why Choose Us</span>
                <h2 className="luxury-heading text-6xl text-white mb-6">Key Benefits</h2>
              </div>
              <div className="grid md:grid-cols-2 gap-8">
                {current.benefits.map((benefit, idx) => (
                  <div key={idx} className="bg-white/5 backdrop-blur-sm border border-gold/20 p-8 rounded-[2rem]">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-gold/20 rounded-full flex items-center justify-center flex-shrink-0">
                        <svg className="w-6 h-6 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                      <h3 className="text-white text-xl font-serif">{benefit}</h3>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* CTA Section */}
          <section className="py-32 bg-white">
            <div className="container mx-auto px-6 text-center">
              <h2 className="luxury-heading text-6xl text-luxury-black mb-8">Ready to Get Started?</h2>
              <p className="text-luxury-black/70 text-xl mb-12 max-w-2xl mx-auto">Contact our team to discuss how we can help you achieve your real estate goals.</p>
              <div className="flex gap-6 justify-center">
                <button 
                  onClick={() => onNavigate && onNavigate('contact')}
                  className="bg-luxury-black text-gold px-12 py-5 rounded-full font-black text-[11px] uppercase tracking-[0.4em] hover:bg-gold hover:text-luxury-black transition-all shadow-2xl"
                >
                  Schedule Consultation
                </button>
                <button 
                  onClick={() => onNavigate && onNavigate('services')}
                  className="bg-transparent border-2 border-luxury-black text-luxury-black px-12 py-5 rounded-full font-black text-[11px] uppercase tracking-[0.4em] hover:bg-luxury-black hover:text-white transition-all"
                >
                  View All Services
                </button>
              </div>
            </div>
          </section>
        </>
      ) : (
        /* Services Grid */
        <section className="py-32 bg-white -mt-32 relative z-10">
          <div className="container mx-auto px-6">
        <div className="grid md:grid-cols-3 gap-12">
              {Object.entries(serviceDetails).map(([key, s]) => (
                <div 
                  key={key} 
                  className="bg-white p-12 rounded-[2.5rem] shadow-xl border border-gray-100 hover:border-gold transition-all cursor-pointer group"
                  onClick={() => onNavigate && onNavigate(`services-${key}`)}
                >
                  <div className="w-20 h-20 bg-gold/10 rounded-full flex items-center justify-center mb-6 group-hover:bg-gold transition-all">
                    <span className="text-gold text-4xl font-serif group-hover:text-luxury-black transition-colors">{s.icon}</span>
                  </div>
              <h3 className="luxury-heading text-2xl mb-4">{s.title}</h3>
                  <p className="text-luxury-black/70 text-sm font-sans mb-8 leading-relaxed font-light">{s.desc}</p>
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate && onNavigate(`services-${key}`);
                    }}
                    className="text-[10px] uppercase tracking-[0.4em] font-black text-gold border-b border-gold/20 pb-1 hover:border-gold transition-colors"
                  >
                    Learn More →
                  </button>
            </div>
          ))}
        </div>
      </div>
        </section>
      )}
    </div>
  );
};

// --- App Orchestration ---

const App = () => {
  const [currentPage, setCurrentPage] = useState('home');
  const [compareList, setCompareList] = useState<string[]>(() => {
    const saved = localStorage.getItem('rr_compare');
    return saved ? JSON.parse(saved) : [];
  });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    localStorage.setItem('rr_compare', JSON.stringify(compareList));
  }, [currentPage, compareList]);

  const handleCompareToggle = (id: string) => {
    setCompareList(prev => {
      if (prev.includes(id)) return prev.filter(item => item !== id);
      return prev.length >= 4 ? [...prev.slice(1), id] : [...prev, id];
    });
  };

  const renderPage = () => {
    if (currentPage.startsWith('detail-')) {
      const id = currentPage.split('detail-')[1];
      return <PropertyDetail id={id} onNavigate={setCurrentPage} />;
    }
    if (currentPage.startsWith('location-')) {
      const loc = currentPage.split('location-')[1];
      return <LocationPage location={loc} onNavigate={setCurrentPage} />;
    }
    if (currentPage.startsWith('properties-')) {
      const type = currentPage.split('properties-')[1];
      const normalizedType = type === 'farmhouse' ? 'Farmhouses / Villas' : type === 'residential' ? 'Residential' : type === 'commercial' ? 'Commercial' : type === 'roi' ? 'ROI Properties' : '';
      return <PropertiesPage onNavigate={setCurrentPage} compareList={compareList} onCompareToggle={handleCompareToggle} filterType={normalizedType} />;
    }
    if (currentPage.startsWith('services-')) {
      const sub = currentPage.split('services-')[1];
      return <ServicesPage subroute={sub} onNavigate={setCurrentPage} />;
    }

    switch (currentPage) {
      case 'home': return <Home onNavigate={setCurrentPage} />;
      case 'about': return <AboutPage onNavigate={setCurrentPage} />;
      case 'services': return <ServicesPage onNavigate={setCurrentPage} />;
      case 'contact': return <ContactPage />;
      case 'properties': return <PropertiesPage onNavigate={setCurrentPage} compareList={compareList} onCompareToggle={handleCompareToggle} filterType="" />;
      case 'compare': return <ComparePage compareList={compareList} onCompareToggle={handleCompareToggle} onNavigate={setCurrentPage} />;
      default: return <Home onNavigate={setCurrentPage} />;
    }
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Header onNavigate={setCurrentPage} />
      <main className="flex-grow">
        {renderPage()}
      </main>
      <Footer onNavigate={setCurrentPage} />
      <AIChatbot onNavigate={setCurrentPage} />

      {compareList.length > 0 && currentPage !== 'compare' && (
        <div className="fixed bottom-0 left-1/2 -translate-x-1/2 z-[90] bg-luxury-black text-white px-10 py-6 border-t-4 border-gold shadow-2xl flex items-center gap-16 rounded-t-[2.5rem] transition-all animate-in slide-in-from-bottom-full">
          <div className="flex items-center gap-6">
            <span className="text-gold text-[11px] uppercase tracking-[0.4em] font-black">Compare ({compareList.length})</span>
            <div className="flex gap-3">
              {compareList.map(id => {
                const prop = PROPERTIES.find(p => p.id === id);
                return (
                  <img 
                    key={id} 
                    src={prop?.images[0] || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=200'} 
                    className="w-14 h-14 object-cover border border-white/20 rounded-2xl" 
                    alt={prop?.title || 'Property'}
                    onError={(e) => {
                      e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=200';
                    }}
                  />
                );
              })}
            </div>
          </div>
          <button onClick={() => setCurrentPage('compare')} className="bg-gold text-luxury-black px-10 py-4 text-[11px] font-black uppercase tracking-[0.3em] rounded-full">Compare Portfolio</button>
        </div>
      )}
    </div>
  );
};

// --- Reusable Content Components (Detail, About, etc.) ---

const AboutPage = ({ onNavigate }: { onNavigate?: (page: string) => void }) => (
  <div className="animate-in fade-in duration-700 bg-luxury-white min-h-screen">
    {/* Hero Section */}
    <section className="bg-luxury-black py-40 text-center relative overflow-hidden">
      <div className="absolute inset-0 opacity-20">
        <img 
          src="https://images.unsplash.com/photo-1577412647305-991150c7d163?auto=format&fit=crop&q=80&w=2000" 
          alt="Royale Realtors India"
          className="w-full h-full object-cover"
          onError={(e) => {
            e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=2000';
          }}
        />
      </div>
      <div className="container mx-auto px-6 relative z-10">
        <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Our Legacy</span>
        <h1 className="luxury-heading text-8xl text-white mb-8">Bespoke Advisory Since 2005</h1>
        <p className="text-white/90 text-xl max-w-3xl mx-auto leading-relaxed font-light font-sans italic">"Founded to redefine real estate for the discerning elite. We operate at the intersection of architecture and investment prudence."</p>
      </div>
    </section>

    {/* Story Section */}
    <section className="py-32 bg-white">
    <div className="container mx-auto px-6">
      <div className="grid lg:grid-cols-2 gap-24 items-center">
        <div>
            <span className="text-gold uppercase tracking-[0.6em] text-[11px] font-black mb-8 block">Our Story</span>
            <h2 className="luxury-heading text-6xl text-luxury-black mb-10 leading-tight">Two Decades of Excellence</h2>
            <div className="space-y-6 text-luxury-black/80 text-lg leading-relaxed font-light">
              <p>Founded in 2005, Royale Realtors India emerged from a vision to transform luxury real estate consulting in India. Our founders recognized that high-net-worth individuals required more than traditional brokerage—they needed bespoke advisory services that understood both the art of architecture and the science of investment.</p>
              <p>Over the past 19 years, we have curated an exclusive portfolio of over ₹5,000 crores in assets, serving 500+ elite clients across South Delhi, Lutyens' Delhi, and Gurgaon. Our success stems from our unwavering commitment to discretion, excellence, and personalized service.</p>
              <p>We specialize in off-market transactions, heritage properties, and strategic investments that align with our clients' long-term wealth preservation goals. Our team combines deep market knowledge with architectural expertise, ensuring every recommendation is both aesthetically exceptional and financially sound.</p>
          </div>
        </div>
          <img 
            src="https://images.unsplash.com/photo-1577412647305-991150c7d163?auto=format&fit=crop&q=80&w=1000" 
            className="w-full h-[700px] object-cover rounded-[3rem] shadow-2xl" 
            alt="Royale Realtors India - Luxury Real Estate Consultancy"
            onError={(e) => {
              e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1000';
            }}
          />
      </div>
    </div>
    </section>

    {/* Stats Section */}
    <section className="py-32 bg-luxury-white">
      <div className="container mx-auto px-6">
        <div className="text-center mb-20">
          <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Our Achievements</span>
          <h2 className="luxury-heading text-6xl text-luxury-black mb-6">By The Numbers</h2>
        </div>
        <div className="grid md:grid-cols-4 gap-12">
          <div className="bg-white p-12 rounded-[3rem] shadow-xl text-center border border-gray-100">
            <div className="text-6xl font-serif text-gold mb-4">₹5K+ Cr</div>
            <div className="text-luxury-black/70 text-[10px] uppercase tracking-[0.3em] font-black">Assets Consulted</div>
          </div>
          <div className="bg-white p-12 rounded-[3rem] shadow-xl text-center border border-gray-100">
            <div className="text-6xl font-serif text-gold mb-4">500+</div>
            <div className="text-luxury-black/70 text-[10px] uppercase tracking-[0.3em] font-black">Elite Clients</div>
          </div>
          <div className="bg-white p-12 rounded-[3rem] shadow-xl text-center border border-gray-100">
            <div className="text-6xl font-serif text-gold mb-4">19</div>
            <div className="text-luxury-black/70 text-[10px] uppercase tracking-[0.3em] font-black">Years Experience</div>
          </div>
          <div className="bg-white p-12 rounded-[3rem] shadow-xl text-center border border-gray-100">
            <div className="text-6xl font-serif text-gold mb-4">98%</div>
            <div className="text-luxury-black/70 text-[10px] uppercase tracking-[0.3em] font-black">Client Satisfaction</div>
          </div>
        </div>
      </div>
    </section>

    {/* Values Section */}
    <section className="py-32 bg-white">
      <div className="container mx-auto px-6">
        <div className="text-center mb-20">
          <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Our Values</span>
          <h2 className="luxury-heading text-6xl text-luxury-black mb-6">What Drives Us</h2>
        </div>
        <div className="grid md:grid-cols-3 gap-12">
          {[
            {
              title: 'Discretion',
              desc: 'Confidentiality is paramount. We handle every transaction with the utmost privacy and discretion, ensuring our clients\' affairs remain completely confidential.',
              icon: '🔒'
            },
            {
              title: 'Excellence',
              desc: 'We set the highest standards in every aspect of our service—from property curation to transaction execution, excellence is non-negotiable.',
              icon: '⭐'
            },
            {
              title: 'Integrity',
              desc: 'Honest advice, transparent dealings, and ethical practices form the foundation of every client relationship we build.',
              icon: '🤝'
            },
            {
              title: 'Expertise',
              desc: 'Our team combines decades of market knowledge with architectural insight, providing advice that is both financially sound and aesthetically exceptional.',
              icon: '🎯'
            },
            {
              title: 'Personalization',
              desc: 'Every client is unique. We craft bespoke solutions tailored to individual needs, preferences, and long-term objectives.',
              icon: '✨'
            },
            {
              title: 'Heritage',
              desc: 'We understand the value of heritage properties and work to preserve architectural legacy while ensuring modern functionality.',
              icon: '🏛️'
            }
          ].map((value, idx) => (
            <div key={idx} className="bg-luxury-white p-12 rounded-[2.5rem] shadow-lg border border-gray-100 hover:border-gold transition-all">
              <div className="text-5xl mb-6">{value.icon}</div>
              <h3 className="luxury-heading text-2xl text-luxury-black mb-4">{value.title}</h3>
              <p className="text-luxury-black/70 text-sm leading-relaxed font-light">{value.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>

    {/* Team Section */}
    <section className="py-32 bg-luxury-black text-white">
      <div className="container mx-auto px-6">
        <div className="text-center mb-20">
          <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Our Team</span>
          <h2 className="luxury-heading text-6xl text-white mb-6">Expert Consultants</h2>
          <p className="text-white/80 text-lg max-w-2xl mx-auto">Meet the professionals who make excellence possible</p>
        </div>
        <div className="grid md:grid-cols-3 gap-12">
          {AGENTS.map((agent) => (
            <div key={agent.id} className="bg-white/5 backdrop-blur-sm border border-gold/20 p-12 rounded-[2.5rem] text-center hover:bg-white/10 transition-all">
              <img 
                src={agent.image} 
                alt={agent.name}
                className="w-32 h-32 rounded-full object-cover border-4 border-gold mx-auto mb-6"
                onError={(e) => {
                  e.currentTarget.src = 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200';
                }}
              />
              <h3 className="luxury-heading text-2xl text-white mb-2">{agent.name}</h3>
              <p className="text-gold text-[10px] uppercase tracking-[0.3em] font-black mb-6">{agent.role}</p>
              <div className="space-y-3 text-white/70 text-sm">
                <div className="flex items-center justify-center gap-2">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                  <span>{agent.phone}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>

    {/* CTA Section */}
    <section className="py-32 bg-white">
      <div className="container mx-auto px-6 text-center">
        <h2 className="luxury-heading text-6xl text-luxury-black mb-8">Ready to Begin Your Journey?</h2>
        <p className="text-luxury-black/70 text-xl mb-12 max-w-2xl mx-auto">Experience the Royale Realtors difference. Connect with our consultants for a confidential consultation.</p>
        <div className="flex gap-6 justify-center">
          <button 
            onClick={() => onNavigate && onNavigate('contact')}
            className="bg-luxury-black text-gold px-12 py-5 rounded-full font-black text-[11px] uppercase tracking-[0.4em] hover:bg-gold hover:text-luxury-black transition-all shadow-2xl"
          >
            Schedule Consultation
          </button>
          <button 
            onClick={() => onNavigate && onNavigate('properties')}
            className="bg-transparent border-2 border-luxury-black text-luxury-black px-12 py-5 rounded-full font-black text-[11px] uppercase tracking-[0.4em] hover:bg-luxury-black hover:text-white transition-all"
          >
            View Our Portfolio
          </button>
        </div>
      </div>
    </section>
  </div>
);

// Location-specific content data
const LOCATION_DATA: Record<string, {
  description: string;
  highlights: string[];
  marketInsight: string;
  avgPrice: string;
  investmentPotential: string;
  nearbyAmenities: string[];
  image: string;
}> = {
  'Greater Kailash': {
    description: 'Greater Kailash stands as one of South Delhi\'s most prestigious residential enclaves, known for its tree-lined avenues, heritage bungalows, and proximity to diplomatic missions.',
    highlights: ['Heritage Architecture', 'Diplomatic Enclave', 'Premium Schools', 'Fine Dining', 'Cultural Hub'],
    marketInsight: 'Greater Kailash has seen consistent appreciation of 8-12% annually, making it one of the most stable luxury real estate markets in Delhi.',
    avgPrice: '₹15-45 Cr',
    investmentPotential: 'High - Prime location with limited supply ensures strong capital appreciation',
    nearbyAmenities: ['Select Citywalk Mall', 'DLF Promenade', 'AIIMS Hospital', 'Nehru Place Business District', 'Lodhi Gardens'],
    image: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200'
  },
  'Panchsheel Park': {
    description: 'An exclusive residential neighborhood characterized by spacious plots, modern villas, and a serene environment, Panchsheel Park offers luxury living away from the city\'s hustle.',
    highlights: ['Spacious Plots', 'Modern Villas', 'Gated Communities', 'Green Spaces', 'Privacy'],
    marketInsight: 'Panchsheel Park has emerged as a preferred destination for high-net-worth individuals seeking exclusivity and tranquility.',
    avgPrice: '₹12-35 Cr',
    investmentPotential: 'Very High - Growing demand with limited inventory',
    nearbyAmenities: ['Panchsheel Club', 'Saket Malls', 'Fortis Hospital', 'Metro Connectivity', 'Golf Course'],
    image: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=1200'
  },
  'Vasant Vihar': {
    description: 'Vasant Vihar represents the pinnacle of luxury living in South Delhi, with sprawling bungalows, diplomatic residences, and world-class infrastructure.',
    highlights: ['Diplomatic Zone', 'Heritage Bungalows', 'International Schools', 'Embassy Row', 'Luxury Retail'],
    marketInsight: 'One of Delhi\'s most exclusive addresses, Vasant Vihar commands premium prices due to its diplomatic status and heritage value.',
    avgPrice: '₹20-60 Cr',
    investmentPotential: 'Premium - Highest value appreciation in South Delhi',
    nearbyAmenities: ['Ambience Mall', 'DLF Emporio', 'Apollo Hospital', 'British School', 'Hyatt Regency'],
    image: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=1200'
  },
  'Shanti Niketan': {
    description: 'Named after Rabindranath Tagore\'s Visva-Bharati, Shanti Niketan is a cultural and educational hub with elegant residences and artistic heritage.',
    highlights: ['Cultural Heritage', 'Educational Institutions', 'Art Galleries', 'Peaceful Environment', 'Intellectual Community'],
    marketInsight: 'Shanti Niketan offers unique value with its cultural significance and proximity to educational institutions.',
    avgPrice: '₹8-25 Cr',
    investmentPotential: 'Stable - Consistent demand from academic and cultural communities',
    nearbyAmenities: ['Delhi University', 'Art Galleries', 'Cultural Centers', 'Metro Station', 'Shopping Complexes'],
    image: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&q=80&w=1200'
  },
  'Chanakyapuri': {
    description: 'Delhi\'s diplomatic enclave, Chanakyapuri houses embassies, diplomatic residences, and ultra-luxury properties in a secure, prestigious environment.',
    highlights: ['Embassy District', 'Diplomatic Immunity', 'Ultra-Luxury', 'High Security', 'International Community'],
    marketInsight: 'Chanakyapuri is the most exclusive and secure residential area in Delhi, with properties rarely available on the open market.',
    avgPrice: '₹25-80 Cr',
    investmentPotential: 'Ultra-Premium - Highest security and exclusivity',
    nearbyAmenities: ['Embassies', 'Diplomatic Clubs', 'International Schools', '5-Star Hotels', 'Government Offices'],
    image: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=1200'
  },
  'Prithviraj Road': {
    description: 'A prestigious address in Lutyens\' Delhi, Prithviraj Road is home to heritage bungalows, ministerial residences, and some of Delhi\'s most valuable real estate.',
    highlights: ['Lutyens\' Delhi', 'Heritage Bungalows', 'Ministerial Area', 'Central Location', 'Historic Significance'],
    marketInsight: 'Properties on Prithviraj Road are among the most coveted in India, with heritage bungalows commanding astronomical prices.',
    avgPrice: '₹30-100+ Cr',
    investmentPotential: 'Ultra-Premium - Heritage value and central location',
    nearbyAmenities: ['India Gate', 'Rashtrapati Bhavan', 'Parliament House', 'Connaught Place', 'Central Park'],
    image: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200'
  },
  'Amrita Shergill Marg': {
    description: 'Named after the renowned artist, this upscale residential area offers modern luxury apartments and penthouses with excellent connectivity.',
    highlights: ['Modern Architecture', 'Luxury Apartments', 'Penthouses', 'Central Location', 'Premium Lifestyle'],
    marketInsight: 'Amrita Shergill Marg has seen rapid development with new luxury projects attracting high-net-worth buyers.',
    avgPrice: '₹10-30 Cr',
    investmentPotential: 'High - Modern infrastructure and central location',
    nearbyAmenities: ['Shopping Malls', 'Restaurants', 'Hospitals', 'Schools', 'Metro Connectivity'],
    image: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=1200'
  },
  'Golf Links': {
    description: 'An exclusive residential area adjacent to the Delhi Golf Club, Golf Links offers luxury living with golf course views and premium amenities.',
    highlights: ['Golf Course Views', 'Exclusive Community', 'Luxury Villas', 'Sports Facilities', 'Green Environment'],
    marketInsight: 'Golf Links commands premium prices due to its proximity to the golf course and exclusive community.',
    avgPrice: '₹18-50 Cr',
    investmentPotential: 'Premium - Unique location with golf course access',
    nearbyAmenities: ['Delhi Golf Club', 'Lodhi Gardens', 'Fine Dining', 'Luxury Hotels', 'Diplomatic Area'],
    image: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=1200'
  },
  'Jor Bagh': {
    description: 'A quiet, upscale residential neighborhood known for its elegant homes, tree-lined streets, and proximity to Lodhi Gardens.',
    highlights: ['Quiet Locality', 'Heritage Homes', 'Green Surroundings', 'Family-Friendly', 'Central Location'],
    marketInsight: 'Jor Bagh offers a perfect blend of tranquility and accessibility, making it ideal for families.',
    avgPrice: '₹12-35 Cr',
    investmentPotential: 'High - Stable appreciation with family appeal',
    nearbyAmenities: ['Lodhi Gardens', 'Khan Market', 'India Habitat Centre', 'Schools', 'Hospitals'],
    image: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&q=80&w=1200'
  },
  'Sunder Nagar': {
    description: 'An exclusive residential area near the Yamuna River, Sunder Nagar offers luxury living with river views and heritage charm.',
    highlights: ['River Views', 'Heritage Architecture', 'Exclusive Community', 'Cultural Sites', 'Peaceful Environment'],
    marketInsight: 'Sunder Nagar\'s proximity to cultural landmarks and river views makes it highly desirable.',
    avgPrice: '₹15-40 Cr',
    investmentPotential: 'High - Unique location with heritage value',
    nearbyAmenities: ['Purana Qila', 'Zoo', 'Museums', 'Cultural Centers', 'Riverside Parks'],
    image: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=1200'
  },
  'DLF Phase 1': {
    description: 'One of Gurgaon\'s first planned residential sectors, DLF Phase 1 offers established infrastructure, premium apartments, and excellent connectivity.',
    highlights: ['Established Sector', 'Premium Apartments', 'Excellent Connectivity', 'Shopping Malls', 'Corporate Hub'],
    marketInsight: 'DLF Phase 1 has matured into a premium residential destination with strong rental yields.',
    avgPrice: '₹3-12 Cr',
    investmentPotential: 'Very High - Established market with high rental demand',
    nearbyAmenities: ['DLF Cyber Hub', 'Ambience Mall', 'Metro Station', 'Hospitals', 'Schools'],
    image: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=1200'
  },
  'DLF Phase 5': {
    description: 'A premium residential sector in Gurgaon known for luxury apartments, world-class amenities, and proximity to corporate offices.',
    highlights: ['Luxury Apartments', 'World-Class Amenities', 'Corporate Proximity', 'Modern Infrastructure', 'High ROI'],
    marketInsight: 'DLF Phase 5 offers excellent investment potential with high rental yields and capital appreciation.',
    avgPrice: '₹4-15 Cr',
    investmentPotential: 'Very High - Strong rental market and appreciation',
    nearbyAmenities: ['Cyber City', 'DLF Cyber Hub', 'Shopping Malls', 'Metro', 'International Schools'],
    image: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=1200'
  },
  'Golf Course Road': {
    description: 'Gurgaon\'s most prestigious address, Golf Course Road is lined with luxury villas, penthouses, and ultra-premium residential projects.',
    highlights: ['Ultra-Luxury', 'Golf Course Access', 'Prestigious Address', 'Villas & Penthouses', 'High-End Lifestyle'],
    marketInsight: 'Golf Course Road commands the highest prices in Gurgaon, attracting ultra-high-net-worth individuals.',
    avgPrice: '₹8-35 Cr',
    investmentPotential: 'Premium - Highest value in Gurgaon',
    nearbyAmenities: ['Golf Courses', 'Luxury Hotels', 'Fine Dining', 'International Schools', 'Corporate Offices'],
    image: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=1200'
  },
  'Sohna Road': {
    description: 'An emerging luxury residential corridor in Gurgaon, Sohna Road offers modern apartments, villas, and excellent connectivity to the city.',
    highlights: ['Emerging Corridor', 'Modern Projects', 'Villas Available', 'Good Connectivity', 'Value Investment'],
    marketInsight: 'Sohna Road presents excellent value with new developments and growing infrastructure.',
    avgPrice: '₹2-8 Cr',
    investmentPotential: 'High - Emerging market with growth potential',
    nearbyAmenities: ['Shopping Complexes', 'Schools', 'Hospitals', 'Metro Extension', 'Highway Access'],
    image: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&q=80&w=1200'
  },
  'Cyber City': {
    description: 'Gurgaon\'s corporate heart, Cyber City offers premium commercial and residential spaces with world-class infrastructure.',
    highlights: ['Corporate Hub', 'Premium Commercial', 'Residential Towers', 'Metro Connectivity', 'Business District'],
    marketInsight: 'Cyber City offers strong rental yields for both residential and commercial properties.',
    avgPrice: '₹5-20 Cr',
    investmentPotential: 'Very High - Strong rental demand from corporate sector',
    nearbyAmenities: ['Corporate Offices', 'DLF Cyber Hub', 'Shopping Malls', 'Metro Station', 'Hotels'],
    image: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=1200'
  },
  'Ambience Island': {
    description: 'A premium residential complex in Gurgaon offering luxury apartments with resort-style amenities and world-class facilities.',
    highlights: ['Resort-Style Living', 'Luxury Apartments', 'Premium Amenities', 'Gated Community', 'High-End Lifestyle'],
    marketInsight: 'Ambience Island represents luxury living at its finest in Gurgaon with premium amenities.',
    avgPrice: '₹6-18 Cr',
    investmentPotential: 'High - Premium location with luxury appeal',
    nearbyAmenities: ['Ambience Mall', 'Golf Course', 'Schools', 'Hospitals', 'Metro'],
    image: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=1200'
  },
  'Nirvana Country': {
    description: 'A gated luxury township in Gurgaon offering villas, apartments, and world-class amenities in a secure, green environment.',
    highlights: ['Gated Township', 'Villas & Apartments', 'Green Environment', 'Security', 'Community Living'],
    marketInsight: 'Nirvana Country offers a complete lifestyle package with excellent appreciation potential.',
    avgPrice: '₹4-12 Cr',
    investmentPotential: 'High - Complete township with all amenities',
    nearbyAmenities: ['Clubhouse', 'Schools', 'Hospitals', 'Shopping', 'Parks'],
    image: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=1200'
  },
  'Chhatarpur Farms': {
    description: 'A unique residential area offering farmhouses, villas, and spacious plots with a rural charm yet urban connectivity.',
    highlights: ['Farmhouses', 'Spacious Plots', 'Rural Charm', 'Privacy', 'Large Land Parcels'],
    marketInsight: 'Chhatarpur Farms offers unique investment opportunities with farmhouse properties and land parcels.',
    avgPrice: '₹5-25 Cr',
    investmentPotential: 'High - Unique property type with growing demand',
    nearbyAmenities: ['Farmhouses', 'Open Spaces', 'Schools', 'Shopping', 'Connectivity'],
    image: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&q=80&w=1200'
  },
  'Westend': {
    description: 'An upscale residential area in South Delhi known for its modern apartments, excellent connectivity, and premium lifestyle.',
    highlights: ['Modern Apartments', 'Excellent Connectivity', 'Premium Lifestyle', 'Shopping', 'Dining'],
    marketInsight: 'Westend offers modern living with excellent connectivity and growing infrastructure.',
    avgPrice: '₹8-22 Cr',
    investmentPotential: 'High - Modern infrastructure and connectivity',
    nearbyAmenities: ['Shopping Malls', 'Metro Station', 'Schools', 'Hospitals', 'Restaurants'],
    image: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&q=80&w=1200'
  },
  'Anand Niketan': {
    description: 'A peaceful residential neighborhood offering elegant homes, tree-lined streets, and a close-knit community atmosphere.',
    highlights: ['Peaceful Environment', 'Elegant Homes', 'Tree-Lined Streets', 'Community Feel', 'Family-Friendly'],
    marketInsight: 'Anand Niketan offers tranquility and elegance, ideal for families seeking peaceful living.',
    avgPrice: '₹10-28 Cr',
    investmentPotential: 'Stable - Family-oriented with consistent demand',
    nearbyAmenities: ['Schools', 'Parks', 'Shopping', 'Hospitals', 'Metro'],
    image: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80&w=1200'
  },
  'Neeti Bagh': {
    description: 'An exclusive residential area known for its heritage homes, diplomatic residences, and premium real estate.',
    highlights: ['Heritage Homes', 'Diplomatic Area', 'Exclusive', 'Premium Real Estate', 'Central Location'],
    marketInsight: 'Neeti Bagh offers exclusivity and heritage value in a prime South Delhi location.',
    avgPrice: '₹15-40 Cr',
    investmentPotential: 'Premium - Heritage and exclusivity value',
    nearbyAmenities: ['Diplomatic Enclave', 'Schools', 'Hospitals', 'Shopping', 'Cultural Sites'],
    image: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200'
  },
  'Gulmohar Park': {
    description: 'A well-established residential colony offering modern apartments, good connectivity, and a balanced lifestyle.',
    highlights: ['Modern Apartments', 'Good Connectivity', 'Balanced Lifestyle', 'Shopping', 'Schools'],
    marketInsight: 'Gulmohar Park offers value with modern living and excellent connectivity.',
    avgPrice: '₹6-18 Cr',
    investmentPotential: 'High - Value proposition with good connectivity',
    nearbyAmenities: ['Shopping Malls', 'Metro', 'Schools', 'Hospitals', 'Parks'],
    image: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&q=80&w=1200'
  }
};

const LocationPage = ({ location, onNavigate }: { location: string, onNavigate: (p: string) => void }) => {
  const filtered = PROPERTIES.filter(p => p.location.toLowerCase().includes(location.toLowerCase()));
  const locationData = LOCATION_DATA[location] || {
    description: `${location} is a prestigious residential area offering luxury properties and excellent connectivity.`,
    highlights: ['Premium Location', 'Excellent Connectivity', 'Luxury Properties', 'Modern Infrastructure'],
    marketInsight: `${location} offers strong investment potential with consistent appreciation.`,
    avgPrice: '₹8-25 Cr',
    investmentPotential: 'High - Strong market fundamentals',
    nearbyAmenities: ['Shopping Malls', 'Schools', 'Hospitals', 'Metro', 'Parks'],
    image: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200'
  };

  return (
    <div className="animate-in fade-in duration-700 bg-luxury-white min-h-screen">
      {/* Hero Section */}
      <section className="bg-luxury-black py-40 text-center relative overflow-hidden">
        <div className="absolute inset-0 opacity-20">
          <img 
            src={locationData.image} 
            alt={location}
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200';
            }}
          />
        </div>
        <div className="container mx-auto px-6 relative z-10">
          <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Elite Location</span>
          <h1 className="luxury-heading text-8xl text-white mb-8">{location}</h1>
          <p className="text-white/90 text-xl max-w-3xl mx-auto leading-relaxed font-light font-sans italic">"{locationData.description}"</p>
        </div>
      </section>

      {/* Location Overview */}
      <section className="py-32 bg-white">
        <div className="container mx-auto px-6">
          <div className="grid lg:grid-cols-2 gap-24 items-center mb-24">
            <div>
              <span className="text-gold uppercase tracking-[0.6em] text-[11px] font-black mb-6 block">About {location}</span>
              <h2 className="luxury-heading text-5xl text-luxury-black mb-8 leading-tight">Location Overview</h2>
              <p className="text-luxury-black/80 text-lg leading-relaxed font-light mb-8">{locationData.description}</p>
              
              <div className="grid grid-cols-2 gap-6 mt-12">
                <div className="bg-luxury-white p-8 rounded-3xl">
                  <div className="text-gold text-3xl font-serif mb-2">{locationData.avgPrice}</div>
                  <div className="text-luxury-black/70 text-[10px] uppercase tracking-[0.3em] font-black">Average Price</div>
                </div>
                <div className="bg-luxury-white p-8 rounded-3xl">
                  <div className="text-gold text-3xl font-serif mb-2">{filtered.length}+</div>
                  <div className="text-luxury-black/70 text-[10px] uppercase tracking-[0.3em] font-black">Properties Available</div>
                </div>
              </div>
            </div>
            
            <div className="relative">
              <img 
                src={locationData.image} 
                alt={`${location} overview`}
                className="w-full h-[600px] object-cover rounded-[3rem] shadow-2xl"
                onError={(e) => {
                  e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200';
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Highlights Section */}
      <section className="py-32 bg-luxury-white">
        <div className="container mx-auto px-6">
          <div className="text-center mb-20">
            <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Key Features</span>
            <h2 className="luxury-heading text-6xl text-luxury-black mb-6">Location Highlights</h2>
          </div>
          <div className="grid md:grid-cols-5 gap-8">
            {locationData.highlights.map((highlight, idx) => (
              <div key={idx} className="bg-white p-8 rounded-[2rem] shadow-lg text-center border border-gray-100 hover:border-gold transition-all">
                <div className="w-16 h-16 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-6">
                  <span className="text-gold text-2xl font-serif">{idx + 1}</span>
                </div>
                <h3 className="text-luxury-black font-serif text-lg mb-2">{highlight}</h3>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Market Insights */}
      <section className="py-32 bg-white">
        <div className="container mx-auto px-6">
          <div className="max-w-4xl mx-auto">
            <span className="text-gold uppercase tracking-[0.6em] text-[11px] font-black mb-6 block text-center">Market Analysis</span>
            <h2 className="luxury-heading text-5xl text-luxury-black mb-12 text-center">Investment Insights</h2>
            
            <div className="bg-luxury-white p-12 rounded-[3rem] shadow-xl mb-8 border-l-4 border-gold">
              <h3 className="text-luxury-black text-2xl font-serif mb-6">Market Overview</h3>
              <p className="text-luxury-black/80 text-lg leading-relaxed font-light mb-8">{locationData.marketInsight}</p>
            </div>

            <div className="bg-luxury-black text-white p-12 rounded-[3rem] shadow-xl">
              <h3 className="text-gold text-2xl font-serif mb-6">Investment Potential</h3>
              <p className="text-white/90 text-lg leading-relaxed font-light">{locationData.investmentPotential}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Nearby Amenities */}
      <section className="py-32 bg-luxury-white">
        <div className="container mx-auto px-6">
          <div className="text-center mb-20">
            <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Convenience</span>
            <h2 className="luxury-heading text-6xl text-luxury-black mb-6">Nearby Amenities</h2>
          </div>
          <div className="grid md:grid-cols-3 gap-8">
            {locationData.nearbyAmenities.map((amenity, idx) => (
              <div key={idx} className="bg-white p-8 rounded-[2rem] shadow-lg border border-gray-100 hover:border-gold transition-all flex items-center gap-6">
                <div className="w-12 h-12 bg-gold/10 rounded-full flex items-center justify-center flex-shrink-0">
                  <svg className="w-6 h-6 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div className="text-luxury-black font-serif text-lg">{amenity}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Properties Section */}
      <section className="py-32 bg-white">
        <div className="container mx-auto px-6">
          <div className="flex flex-col md:flex-row justify-between items-end mb-24 gap-8">
            <div className="max-w-xl">
              <span className="text-gold uppercase tracking-[0.6em] mb-6 block text-xs font-black">Available Properties</span>
              <h2 className="luxury-heading text-6xl text-luxury-black leading-tight">Properties in {location}</h2>
              <p className="text-luxury-black/70 text-lg mt-6 font-light italic">Browse our exclusive collection of {filtered.length} premium properties</p>
            </div>
            <button 
              onClick={() => onNavigate('properties')} 
              className="text-luxury-black border-b-2 border-gold pb-2 text-[10px] uppercase tracking-[0.4em] font-black hover:text-gold transition-all"
            >
              View All Properties
            </button>
          </div>
          
          {filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
              {filtered.slice(0, 6).map(p => (
                <PropertyCard 
                  key={p.id} 
                  property={p} 
                  isComparing={false} 
                  onCompareToggle={() => {}} 
                  onClick={() => onNavigate(`detail-${p.id}`)} 
                />
              ))}
        </div>
          ) : (
            <div className="bg-luxury-white p-24 rounded-[3rem] text-center">
              <p className="text-luxury-black/70 text-xl italic mb-8">No properties currently available in {location}</p>
              <button 
                onClick={() => onNavigate('contact')}
                className="bg-luxury-black text-gold px-12 py-5 rounded-full font-black text-[11px] uppercase tracking-[0.4em] hover:bg-gold hover:text-luxury-black transition-all"
              >
                Contact Us for Availability
              </button>
      </div>
          )}
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-32 bg-luxury-black text-white">
        <div className="container mx-auto px-6 text-center">
          <h2 className="luxury-heading text-6xl text-white mb-8">Interested in {location}?</h2>
          <p className="text-white/80 text-xl mb-12 max-w-2xl mx-auto">Connect with our luxury real estate consultants for exclusive property viewings and personalized investment advice.</p>
          <div className="flex gap-6 justify-center">
            <button 
              onClick={() => onNavigate('contact')}
              className="bg-gold text-luxury-black px-12 py-5 rounded-full font-black text-[11px] uppercase tracking-[0.4em] hover:bg-white hover:scale-105 transition-all shadow-2xl"
            >
              Schedule Consultation
            </button>
            <button 
              onClick={() => onNavigate('properties')}
              className="bg-transparent border-2 border-gold text-gold px-12 py-5 rounded-full font-black text-[11px] uppercase tracking-[0.4em] hover:bg-gold hover:text-luxury-black transition-all"
            >
              Browse All Properties
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

const PropertyDetail = ({ id, onNavigate }: { id: string, onNavigate: (p: string) => void }) => {
  const property = PROPERTIES.find(p => p.id === id);
  const [insight, setInsight] = useState<string>('Analysing strategic parameters...');
  const [activeTab, setActiveTab] = useState<'dossier' | 'amenities' | 'plans'>('dossier');
  const [activePlan, setActivePlan] = useState(0);
  const agent = AGENTS.find(a => a.id === property?.agentId);

  useEffect(() => { if (property) getPropertyInsights(property.title, property.description).then(setInsight); }, [property]);
  if (!property) return <div className="py-24 text-center">Asset not found.</div>;

  return (
    <div className="animate-in fade-in duration-700 bg-white">
      <section className="bg-luxury-black py-24 relative">
        <div className="container mx-auto px-6">
          <button onClick={() => onNavigate('properties')} className="text-gold text-[11px] uppercase tracking-[0.4em] font-black mb-16 flex items-center gap-4 hover:text-white transition-colors">← Portfolio</button>
          <div className="flex flex-col lg:flex-row justify-between items-end gap-12">
            <div><span className="text-gold uppercase tracking-[0.6em] text-[11px] font-black mb-6 block border-l-4 border-gold pl-6">{property.type} Portfolio</span><h1 className="luxury-heading text-7xl text-white">{property.title}</h1></div>
            <div className="text-right"><span className="text-gold text-6xl font-serif block mb-3">{property.price}</span></div>
          </div>
        </div>
      </section>
      
      <section className="py-32 bg-luxury-white">
        <div className="container mx-auto px-6 grid lg:grid-cols-3 gap-24">
          <div className="lg:col-span-2 space-y-24">
            <div className="rounded-[3rem] overflow-hidden shadow-2xl h-[700px] bg-luxury-black/5">
              <img 
                src={property.images[0]} 
                className="w-full h-full object-cover" 
                alt={property.title}
                onError={(e) => {
                  e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200';
                }}
              />
            </div>
            
            <div className="bg-white p-12 rounded-[3rem] shadow-xl">
              <div className="flex gap-12 border-b border-gray-100 mb-12 pb-6">
                {['dossier', 'amenities', 'plans'].map((tab: any) => (
                  <button key={tab} onClick={() => setActiveTab(tab)} className={`text-[11px] uppercase tracking-widest font-black pb-4 border-b-2 transition-all ${activeTab === tab ? 'border-gold text-luxury-black' : 'border-transparent text-luxury-grey'}`}>{tab}</button>
                ))}
              </div>
              
              {activeTab === 'dossier' && (
                <div className="space-y-12 animate-in fade-in">
                  <div className="bg-luxury-black/5 p-12 rounded-[2rem] border-l-4 border-gold italic font-serif text-3xl leading-relaxed text-luxury-black">"{insight}"</div>
                  <p className="text-luxury-black/80 text-xl leading-relaxed font-light font-sans">{property.description}</p>
                </div>
              )}
              {activeTab === 'plans' && (
                <div className="animate-in fade-in">
                  {property.floorPlans && property.floorPlans.length > 0 ? (
                    <>
                      <div className="flex gap-4 mb-8 overflow-x-auto pb-4">
                        {property.floorPlans.map((plan, idx) => (
                          <button
                            key={idx}
                            onClick={() => setActivePlan(idx)}
                            className={`px-6 py-3 rounded-full text-[10px] uppercase tracking-[0.3em] font-black transition-all ${
                              activePlan === idx 
                                ? 'bg-luxury-black text-gold' 
                                : 'bg-luxury-white text-luxury-grey hover:bg-gray-100'
                            }`}
                          >
                            Plan {idx + 1}
                          </button>
                        ))}
                      </div>
                      <FloorPlanViewer src={property.floorPlans[activePlan]} />
                    </>
                  ) : (
                    <div className="bg-luxury-white p-24 rounded-[2rem] text-center">
                      <p className="text-luxury-grey text-lg italic">Floor plans coming soon</p>
                    </div>
                  )}
                </div>
              )}
              {activeTab === 'amenities' && (
                <div className="grid md:grid-cols-2 gap-12 animate-in fade-in">
                  {property.amenities.map(a => <div key={a} className="flex items-center gap-4 text-sm font-sans uppercase tracking-widest text-luxury-black/70"><div className="w-2 h-2 bg-gold rounded-full"></div> {a}</div>)}
                </div>
              )}
            </div>
          </div>
          <aside>
            <div className="bg-luxury-black p-12 text-white rounded-[3rem] sticky top-40 shadow-2xl">
              <h4 className="luxury-heading text-2xl text-gold mb-10 border-b border-gold/20 pb-4">Agent Concierge</h4>
              {agent && (
                <div className="flex items-center gap-6 mb-12">
                  <img 
                    src={agent.image} 
                    className="w-20 h-20 rounded-full object-cover border-2 border-gold" 
                    alt={agent.name}
                    onError={(e) => {
                      e.currentTarget.src = 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200';
                    }}
                  />
                  <div><p className="text-xl font-serif">{agent.name}</p><p className="text-gold text-[10px] uppercase font-black tracking-widest">{agent.role}</p></div>
                </div>
              )}
              <button className="w-full bg-gold text-luxury-black py-5 rounded-full font-black text-[11px] uppercase tracking-[0.4em] shadow-2xl hover:bg-white transition-all mb-4">Book Private Tour</button>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
};

const ContactPage = () => (
  <div className="animate-in fade-in bg-luxury-white min-h-screen">
    {/* Hero Section */}
    <section className="bg-luxury-black py-40 text-center relative overflow-hidden">
      <div className="container mx-auto px-6 relative z-10">
        <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Get In Touch</span>
        <h1 className="luxury-heading text-8xl text-white mb-8">Connect With Us</h1>
        <p className="text-white/90 text-xl max-w-3xl mx-auto leading-relaxed font-light font-sans italic">Confidential consultations for legacy assets. We're here to guide your real estate journey.</p>
      </div>
    </section>

    {/* Contact Methods */}
    <section className="py-32 bg-white">
      <div className="container mx-auto px-6">
        <div className="grid md:grid-cols-3 gap-12 mb-24">
          <div className="bg-luxury-white p-12 rounded-[2.5rem] shadow-xl border border-gray-100 text-center">
            <div className="w-20 h-20 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-10 h-10 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
            </div>
            <h3 className="luxury-heading text-2xl text-luxury-black mb-4">Phone</h3>
            <p className="text-luxury-black/70 text-lg mb-2">+91 11 4500 0000</p>
            <p className="text-luxury-black/50 text-sm">Mon-Sat, 9 AM - 7 PM</p>
          </div>
          
          <div className="bg-luxury-white p-12 rounded-[2.5rem] shadow-xl border border-gray-100 text-center">
            <div className="w-20 h-20 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-10 h-10 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <h3 className="luxury-heading text-2xl text-luxury-black mb-4">Email</h3>
            <p className="text-luxury-black/70 text-lg mb-2">concierge@royalerealtors.com</p>
            <p className="text-luxury-black/50 text-sm">We respond within 24 hours</p>
          </div>
          
          <div className="bg-luxury-white p-12 rounded-[2.5rem] shadow-xl border border-gray-100 text-center">
            <div className="w-20 h-20 bg-gold/10 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-10 h-10 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <h3 className="luxury-heading text-2xl text-luxury-black mb-4">Office</h3>
            <p className="text-luxury-black/70 text-lg mb-2">South Delhi, New Delhi</p>
            <p className="text-luxury-black/50 text-sm">By appointment only</p>
          </div>
        </div>
      </div>
    </section>

    {/* Contact Form */}
    <section className="py-32 bg-luxury-white">
      <div className="container mx-auto px-6">
        <div className="max-w-4xl mx-auto bg-white p-24 rounded-[4rem] shadow-2xl border border-gray-100">
      <div className="text-center mb-16">
            <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Inquiry Form</span>
            <h2 className="luxury-heading text-5xl text-luxury-black mb-6">Request A Consultation</h2>
            <p className="text-luxury-black/70 font-sans font-light italic text-lg">Fill out the form below and our team will contact you within 24 hours.</p>
      </div>
      <form className="space-y-12" onSubmit={e => e.preventDefault()}>
        <div className="grid md:grid-cols-2 gap-12">
              <div className="space-y-4">
                <label className="text-gold text-[10px] uppercase tracking-widest font-black block">Full Name</label>
                <input 
                  type="text" 
                  className="w-full border-b-2 border-gray-200 py-4 outline-none font-sans text-xl focus:border-gold transition-colors" 
                  placeholder="Mr. Aditya Malhotra" 
                />
        </div>
              <div className="space-y-4">
                <label className="text-gold text-[10px] uppercase tracking-widest font-black block">Email</label>
                <input 
                  type="email" 
                  className="w-full border-b-2 border-gray-200 py-4 outline-none font-sans text-xl focus:border-gold transition-colors" 
                  placeholder="concierge@royalerealtors.com" 
                />
              </div>
            </div>
            <div className="grid md:grid-cols-2 gap-12">
              <div className="space-y-4">
                <label className="text-gold text-[10px] uppercase tracking-widest font-black block">Phone</label>
                <input 
                  type="tel" 
                  className="w-full border-b-2 border-gray-200 py-4 outline-none font-sans text-xl focus:border-gold transition-colors" 
                  placeholder="+91 98XXX XXXXX" 
                />
              </div>
              <div className="space-y-4">
                <label className="text-gold text-[10px] uppercase tracking-widest font-black block">Property Interest</label>
                <select className="w-full border-b-2 border-gray-200 py-4 outline-none font-sans text-xl focus:border-gold transition-colors bg-transparent">
                  <option>Residential</option>
                  <option>Commercial</option>
                  <option>Farmhouse / Villa</option>
                  <option>ROI Investment</option>
                  <option>Other</option>
                </select>
              </div>
            </div>
            <div className="space-y-4">
              <label className="text-gold text-[10px] uppercase tracking-widest font-black block">Message</label>
              <textarea 
                className="w-full border-b-2 border-gray-200 py-4 outline-none font-sans text-xl h-32 focus:border-gold transition-colors resize-none" 
                placeholder="Briefly describe your interest, budget range, preferred location, or any specific requirements..."
              ></textarea>
            </div>
            <button 
              type="submit"
              className="w-full bg-luxury-black text-gold py-6 rounded-full font-black text-[11px] uppercase tracking-[0.4em] shadow-2xl hover:bg-gold hover:text-luxury-black transition-all"
            >
              Submit Portfolio Request
            </button>
      </form>
    </div>
      </div>
    </section>

    {/* Office Locations */}
    <section className="py-32 bg-white">
      <div className="container mx-auto px-6">
        <div className="text-center mb-20">
          <span className="text-gold uppercase tracking-[0.8em] text-[11px] font-black mb-6 block">Our Offices</span>
          <h2 className="luxury-heading text-6xl text-luxury-black mb-6">Visit Us</h2>
        </div>
        <div className="grid md:grid-cols-2 gap-12">
          <div className="bg-luxury-white p-12 rounded-[3rem] shadow-xl border border-gray-100">
            <h3 className="luxury-heading text-3xl text-luxury-black mb-6">South Delhi Office</h3>
            <p className="text-luxury-black/70 text-lg mb-8 leading-relaxed">
              Greater Kailash, New Delhi 110048<br />
              By appointment only
            </p>
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <svg className="w-6 h-6 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
                <span className="text-luxury-black/80">+91 11 4500 0000</span>
              </div>
              <div className="flex items-center gap-4">
                <svg className="w-6 h-6 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <span className="text-luxury-black/80">concierge@royalerealtors.com</span>
              </div>
            </div>
          </div>
          
          <div className="bg-luxury-white p-12 rounded-[3rem] shadow-xl border border-gray-100">
            <h3 className="luxury-heading text-3xl text-luxury-black mb-6">Gurgaon Office</h3>
            <p className="text-luxury-black/70 text-lg mb-8 leading-relaxed">
              DLF Cyber City, Gurgaon 122002<br />
              By appointment only
            </p>
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <svg className="w-6 h-6 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
                <span className="text-luxury-black/80">+91 124 4500 0000</span>
              </div>
              <div className="flex items-center gap-4">
                <svg className="w-6 h-6 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <span className="text-luxury-black/80">gurgaon@royalerealtors.com</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    {/* Map Section Placeholder */}
    <section className="py-32 bg-luxury-black">
      <div className="container mx-auto px-6">
        <div className="bg-white/5 backdrop-blur-sm border border-gold/20 rounded-[3rem] p-24 text-center">
          <h3 className="luxury-heading text-4xl text-white mb-6">Find Us</h3>
          <p className="text-white/80 text-lg mb-8">Our offices are located in prime locations across Delhi NCR</p>
          <div className="bg-luxury-black/50 h-96 rounded-[2rem] flex items-center justify-center border border-gold/20">
            <p className="text-white/60 text-lg italic">Map integration available</p>
          </div>
        </div>
      </div>
    </section>
  </div>
);

const ComparePage = ({ compareList, onCompareToggle, onNavigate }: any) => {
  const selected = PROPERTIES.filter(p => compareList.includes(p.id));
  return (
    <div className="py-32 bg-luxury-white min-h-screen">
      <div className="container mx-auto px-6">
        <h1 className="luxury-heading text-7xl text-luxury-black mb-24 text-center">Portfolio Comparison</h1>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
          {selected.map(p => (
            <div key={p.id} className="bg-white rounded-[2.5rem] overflow-hidden shadow-2xl border border-gray-100 p-8 space-y-8 relative">
              <button onClick={() => onCompareToggle(p.id)} className="absolute top-4 right-4 bg-red-500 text-white p-2 rounded-full text-xs">×</button>
              <img 
                src={p.images[0]} 
                className="w-full h-48 object-cover rounded-3xl" 
                alt={p.title}
                onError={(e) => {
                  e.currentTarget.src = 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&q=80&w=1200';
                }}
              />
              <div><h3 className="luxury-heading text-2xl mb-2">{p.title}</h3><p className="text-gold font-bold text-xl">{p.price}</p></div>
              <div className="space-y-4 border-t border-gray-50 pt-6">
                <p className="text-[10px] uppercase tracking-widest text-luxury-grey">Area: <span className="text-luxury-black font-bold">{p.area}</span></p>
                <p className="text-[10px] uppercase tracking-widest text-luxury-grey">Type: <span className="text-luxury-black font-bold">{p.type}</span></p>
                <button onClick={() => onNavigate(`detail-${p.id}`)} className="w-full bg-luxury-black text-gold py-4 rounded-full font-black text-[10px] uppercase tracking-widest">Full Dossier</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default App;
