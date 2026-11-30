import React, { useState, useEffect } from 'react';
import { X, CheckCircle, Clock, Link, Unlink, Map, LayoutGrid } from 'lucide-react';

class LocalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-red-900 text-white p-8">
            <h1 className="text-3xl font-bold mb-4">TableSelectorModal Crashed</h1>
            <pre className="bg-black/50 p-4 rounded text-left whitespace-pre-wrap">{this.state.error?.message}</pre>
            <pre className="bg-black/50 p-4 rounded text-left whitespace-pre-wrap mt-4 text-xs">{this.state.error?.stack}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

const TableSelectorModalInner = ({ branchId, openTicketsList, onSelectTable, onClose }) => {
    const [areas, setAreas] = useState([]);
    const [tables, setTables] = useState([]);
    const [activeAreaId, setActiveAreaId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isMergeMode, setIsMergeMode] = useState(false);
    const [mergeParentId, setMergeParentId] = useState(null);
    const [viewMode, setViewMode] = useState('map'); // 'map' | 'grid'

    useEffect(() => {
        const fetchAreasAndTables = async () => {
            try {
                if (!branchId) return;
                
                // Fetch areas
                const areasRes = await fetch(`/api/areas?branch_id=${branchId}`);
                const areasData = await areasRes.json();
                if (Array.isArray(areasData)) {
                    setAreas(areasData);
                    if (areasData.length >= 1) {
                        setActiveAreaId(areasData[0].id);
                    }
                } else {
                    setAreas([]);
                }

                // Fetch tables
                const tablesRes = await fetch(`/api/tables?branch_id=${branchId}`);
                const tablesData = await tablesRes.json();
                if (Array.isArray(tablesData)) {
                    setTables(tablesData);
                } else {
                    setTables([]);
                }
            } catch (err) {
                console.error("Failed to fetch areas/tables:", err);
                setAreas([]);
                setTables([]);
            } finally {
                setLoading(false);
            }
        };

        fetchAreasAndTables();
    }, [branchId]);

    const activeArea = areas.find(a => a.id === activeAreaId);
    const activeTables = tables.filter(t => t.area_id === activeAreaId);

    // Calculate occupied tables based on openTicketsList
    const getTableTickets = (table) => {
        if (!openTicketsList) return [];
        const parentId = table.merged_with_table_id || table.id;
        const familyTableIds = [parentId, ...tables.filter(t => t.merged_with_table_id == parentId).map(t => t.id)];
        return openTicketsList.filter(ot => familyTableIds.some(fid => fid == ot.table_id));
    };

    const handleTableClick = async (table) => {
        const isChild = !!table.merged_with_table_id;

        if (isMergeMode) {
            if (!mergeParentId) {
                if (isChild) {
                    alert("This table is already merged into another table. Select a parent table first.");
                    return;
                }
                setMergeParentId(table.id);
            } else {
                if (table.id === mergeParentId) {
                    setMergeParentId(null); // Deselect parent
                    return;
                }
                
                // Toggle merge link
                const newParentId = isChild && table.merged_with_table_id === mergeParentId ? null : mergeParentId;
                try {
                    await fetch(`/api/tables/${table.id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ merged_with_table_id: newParentId })
                    });
                    // Update local state
                    setTables(tables.map(t => t.id === table.id ? { ...t, merged_with_table_id: newParentId } : t));
                } catch(e) { console.error(e); }
            }
        } else {
            // Normal click -> save to parent
            let targetTable = table;
            if (table.merged_with_table_id) {
                targetTable = tables.find(t => t.id == table.merged_with_table_id) || table;
            }
            
            // Calculate combined name and total capacity for merged tables
            const family = [targetTable, ...tables.filter(t => t.merged_with_table_id == targetTable.id)];
            let combinedName = targetTable.name;
            let totalCapacity = targetTable.capacity;
            
            if (family.length > 1) {
                combinedName = family.map(t => t.name).join(''); // e.g. A1A2A3
                totalCapacity = family.reduce((sum, t) => sum + (t.capacity || 4), 0);
            }
            
            onSelectTable({ ...targetTable, combinedName, totalCapacity }, activeArea);
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex flex-col bg-black/95 backdrop-blur-md">
            {/* Header */}
            <div className="min-h-14 sm:h-16 border-b border-white/10 flex flex-wrap items-center justify-between px-3 sm:px-6 py-2 bg-charcoal-dark/80 gap-2 shrink-0">
                <div className="flex items-center gap-2 sm:gap-4 overflow-x-auto no-scrollbar py-0.5">
                    <h2 className="text-sm sm:text-base font-bold text-white uppercase tracking-wider shrink-0">Select Table</h2>
                    {activeAreaId !== null && (
                        <div className="flex gap-1 bg-black/40 p-1 rounded-lg shrink-0">
                            {areas.map(area => (
                                <button
                                    key={area.id}
                                    onClick={() => setActiveAreaId(area.id)}
                                    className={`px-3 py-1 rounded text-xs font-bold transition-colors whitespace-nowrap ${
                                        activeAreaId === area.id 
                                        ? 'bg-butterscotch text-charcoal' 
                                        : 'text-gray-400 hover:text-white hover:bg-white/10'
                                    }`}
                                >
                                    {area.name}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
                
                <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto">
                    {/* View Mode Toggle: Map vs List */}
                    <div className="flex bg-black/50 p-0.5 rounded-lg border border-white/10">
                        <button
                            onClick={() => setViewMode('map')}
                            className={`px-2.5 py-1 rounded text-xs font-bold transition-all flex items-center gap-1 ${
                                viewMode === 'map' ? 'bg-butterscotch text-charcoal' : 'text-gray-400 hover:text-white'
                            }`}
                            title="Map View"
                        >
                            <Map size={13} /> <span className="hidden sm:inline">Map</span>
                        </button>
                        <button
                            onClick={() => setViewMode('grid')}
                            className={`px-2.5 py-1 rounded text-xs font-bold transition-all flex items-center gap-1 ${
                                viewMode === 'grid' ? 'bg-butterscotch text-charcoal' : 'text-gray-400 hover:text-white'
                            }`}
                            title="Grid View"
                        >
                            <LayoutGrid size={13} /> <span className="hidden sm:inline">Grid</span>
                        </button>
                    </div>

                    <button
                        onClick={() => {
                            setIsMergeMode(!isMergeMode);
                            setMergeParentId(null);
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-xs transition-colors ${
                            isMergeMode 
                            ? 'bg-butterscotch text-charcoal shadow-[0_0_15px_rgba(230,172,0,0.3)]' 
                            : 'bg-white/5 text-gray-400 hover:text-white hover:bg-white/10 border border-white/10'
                        }`}
                    >
                        {isMergeMode ? <Link size={14} /> : <Unlink size={14} />}
                        <span className="hidden xs:inline">{isMergeMode ? 'Merge Active' : 'Merge'}</span>
                    </button>
                    
                    <button 
                        onClick={onClose}
                        className="text-gray-400 hover:text-white transition-colors bg-white/5 p-1.5 sm:p-2 rounded-lg cursor-pointer"
                        title="Close"
                    >
                        <X size={20} />
                    </button>
                </div>
            </div>

            {/* Map / Grid Content Area */}
            <div className="flex-1 relative overflow-auto p-2 sm:p-4 flex items-center justify-center">
                {loading ? (
                    <div className="text-white text-base animate-pulse">Loading Map...</div>
                ) : activeAreaId === null && areas.length > 1 ? (
                    <div className="w-full h-full flex items-center justify-center">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl w-full p-4">
                            {areas.map(area => (
                                <button 
                                    key={area.id}
                                    onClick={() => setActiveAreaId(area.id)}
                                    className="bg-charcoal-dark border border-white/20 hover:border-butterscotch hover:bg-white/5 rounded-2xl p-8 flex flex-col items-center justify-center gap-3 transition-all shadow-xl group cursor-pointer"
                                >
                                    <span className="text-2xl font-bold text-white group-hover:text-butterscotch uppercase tracking-widest">{area.name}</span>
                                    <span className="text-gray-400 text-xs">Click to view tables</span>
                                </button>
                            ))}
                        </div>
                    </div>
                ) : activeArea ? (
                    viewMode === 'grid' ? (
                        /* Mobile Responsive Grid View */
                        <div className="w-full max-w-4xl p-2 sm:p-4 overflow-y-auto max-h-full custom-scrollbar">
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                {activeTables.map(table => {
                                    if (table.is_enabled === false) return null;
                                    const isParent = tables.some(t => t.merged_with_table_id == table.id);
                                    const isChild = !!table.merged_with_table_id;
                                    const tickets = getTableTickets(table);
                                    const isOccupied = tickets.length > 0;
                                    const isMergeParent = isMergeMode && mergeParentId == table.id;
                                    const isMergeChild = isMergeMode && table.merged_with_table_id == mergeParentId && mergeParentId !== null;

                                    return (
                                        <button
                                            key={table.id}
                                            onClick={() => handleTableClick(table)}
                                            className={`p-4 rounded-xl border flex flex-col justify-between text-left transition-all relative overflow-hidden group cursor-pointer ${
                                                isMergeParent 
                                                    ? 'bg-blue-600/30 border-blue-400 ring-2 ring-blue-500' 
                                                    : isMergeChild 
                                                    ? 'bg-blue-900/30 border-blue-600'
                                                    : isOccupied
                                                    ? 'bg-red-950/40 border-red-500/50 hover:border-red-400'
                                                    : 'bg-[#18191b] border-white/10 hover:border-butterscotch hover:bg-white/5'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between mb-2">
                                                <span className={`text-xl font-black ${isOccupied ? 'text-red-300' : 'text-white'}`}>
                                                    {table.name}
                                                </span>
                                                <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                                                    isOccupied ? 'bg-red-500/20 text-red-400' : 'bg-butterscotch/20 text-butterscotch'
                                                }`}>
                                                    {isOccupied ? `${tickets.length} Ticket(s)` : 'Open'}
                                                </span>
                                            </div>
                                            
                                            <div className="text-xs text-gray-400 flex items-center justify-between">
                                                <span>Cap: <strong className="text-white">{table.capacity || 4}</strong></span>
                                                {isChild && <span className="text-[10px] text-blue-400 italic">Merged</span>}
                                            </div>

                                            {isOccupied && (
                                                <div className="mt-2.5 pt-2 border-t border-white/10 text-xs text-butterscotch font-bold flex justify-between">
                                                    <span>Total:</span>
                                                    <span>₱{tickets.reduce((sum, t) => sum + parseFloat(t.gross_amount || 0), 0).toFixed(2)}</span>
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        /* Responsive Map View */
                        <div 
                            className="relative border border-white/10 shadow-2xl rounded-xl overflow-hidden w-full max-w-[800px] aspect-[4/3] max-h-[75vh]"
                            style={{ 
                                backgroundImage: activeArea.map_image_url ? `url(${activeArea.map_image_url})` : 'none',
                                backgroundSize: 'contain',
                                backgroundPosition: 'center',
                                backgroundRepeat: 'no-repeat',
                                backgroundColor: '#141517'
                            }}
                        >
                            {!activeArea.map_image_url && (
                                <div className="absolute inset-0 flex items-center justify-center text-gray-600 font-bold text-base sm:text-xl uppercase tracking-widest">
                                    No Map Image Found
                                </div>
                            )}

                            {/* Dashed lines for merged tables */}
                            <svg className="absolute inset-0 w-full h-full pointer-events-none z-0">
                                {activeTables.filter(t => t.merged_with_table_id).map(childTable => {
                                    const parentTable = activeTables.find(t => t.id == childTable.merged_with_table_id);
                                    if (!parentTable) return null;
                                    return (
                                        <line 
                                            key={`line-${childTable.id}`}
                                            x1={`${parentTable.x_position}%`}
                                            y1={`${parentTable.y_position}%`}
                                            x2={`${childTable.x_position}%`}
                                            y2={`${childTable.y_position}%`}
                                            stroke="#3b82f6"
                                            strokeWidth="3"
                                            strokeDasharray="6,4"
                                            className="opacity-70"
                                        />
                                    );
                                })}
                            </svg>

                            {/* Table pins */}
                            {activeTables.map(table => {
                                if (table.is_enabled === false) return null;
                                
                                const isParent = tables.some(t => t.merged_with_table_id == table.id);
                                const isChild = !!table.merged_with_table_id;
                                const tickets = getTableTickets(table);
                                const isOccupied = tickets.length > 0;
                                
                                const isMergeParent = isMergeMode && mergeParentId == table.id;
                                const isMergeChild = isMergeMode && table.merged_with_table_id == mergeParentId && mergeParentId !== null;

                                return (
                                    <button 
                                        key={table.id}
                                        onClick={() => handleTableClick(table)}
                                        className={`absolute w-12 h-12 sm:w-16 sm:h-16 border-2 rounded-full flex flex-col items-center justify-center shadow-lg transform -translate-x-1/2 -translate-y-1/2 group transition-all hover:scale-110 focus:outline-none cursor-pointer ${
                                            isMergeParent 
                                            ? 'bg-blue-500 border-blue-300 ring-4 ring-blue-500/50' 
                                            : isMergeChild 
                                            ? 'bg-blue-900 border-blue-500'
                                            : isChild 
                                            ? 'bg-white/10 border-dashed border-gray-400 opacity-80'
                                            : isOccupied 
                                            ? 'bg-red-500/90 border-red-300' 
                                            : 'bg-butterscotch border-white hover:bg-butterscotch/90'
                                        }`}
                                        style={{ 
                                            left: `${table.x_position}%`, 
                                            top: `${table.y_position}%`,
                                        }}
                                    >
                                        <span className={`font-black leading-none text-sm sm:text-base ${isOccupied ? 'text-white' : 'text-charcoal'}`}>
                                            {table.name}
                                        </span>
                                        <span className={`text-[8px] sm:text-[9px] leading-none mt-0.5 sm:mt-1 font-bold tracking-wider ${isOccupied ? 'text-white/80' : 'text-charcoal/70'}`}>
                                            CAP:{table.capacity}
                                        </span>
                                        
                                        {/* Occupied count badge */}
                                        {isOccupied && (
                                            <div className="absolute -top-1.5 -right-1.5 bg-red-600 text-white text-[10px] font-bold rounded-full w-5 h-5 flex items-center justify-center border border-charcoal-dark shadow-xl">
                                                {tickets.length}
                                            </div>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )
                ) : (
                    <div className="text-gray-500 text-sm">No map areas configured for this branch.</div>
                )}
            </div>
            
            {/* Footer */}
            <div className="h-12 border-t border-white/10 bg-charcoal-dark/70 flex items-center justify-center text-gray-400 text-xs px-4 text-center shrink-0">
                {isMergeMode 
                    ? (mergeParentId ? "Click other tables to merge them into the selected parent table." : "Click a primary table to become the parent.")
                    : "Tap any table to assign the active ticket to it."
                }
            </div>
        </div>
    );
};

const TableSelectorModal = (props) => (
  <LocalErrorBoundary>
    <TableSelectorModalInner {...props} />
  </LocalErrorBoundary>
);

export default TableSelectorModal;
