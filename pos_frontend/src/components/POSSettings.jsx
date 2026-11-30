import React, { useState, useEffect } from 'react';
import { Settings, Printer, CheckCircle, AlertTriangle, Wifi, Loader2, Trash2, Edit3, X, RefreshCw, LayoutGrid, List, Copy, Layers, Store, Monitor, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { readPrintAgentConfig, writePrintAgentConfig } from '../utils/printerAgent';

export default function POSSettings({ onMenuClick, onBack }) {
    const { cashier } = useAuth();
    const [activeTab, setActiveTab] = useState('General');
    
    // --- General Settings State ---
    const [useCamera, setUseCamera] = useState(
        localStorage.getItem('pos_use_camera') === 'true'
    );
    const [darkMode, setDarkMode] = useState(
        localStorage.getItem('pos_dark_mode') || 'system'
    );
    const [homeLayout, setHomeLayout] = useState(
        localStorage.getItem('pos_home_layout') || 'grid'
    );

    // --- Printers State ---
    const [printersList, setPrintersList] = useState([]);
    const [allPrintersList, setAllPrintersList] = useState([]);
    const [posDevices, setPosDevices] = useState([]);
    const [branches, setBranches] = useState([]);
    const [copyingPrinterId, setCopyingPrinterId] = useState(null);
    
    const [newPrinter, setNewPrinter] = useState({
        name: '', type: 'counter', connection_type: 'network', ip_address: '', port: 9100, paper_width: '58mm', pos_device_id: '', auto_print: true
    });
    const [testingPrinterId, setTestingPrinterId] = useState(null);
    const [editingPrinterId, setEditingPrinterId] = useState(null);
    const [testResults, setTestResults] = useState({});
    const [printAgent, setPrintAgent] = useState(() => readPrintAgentConfig(localStorage));

    const [toast, setToast] = useState(null);
    const [deleteModal, setDeleteModal] = useState(null);
    const [copyConfirmModal, setCopyConfirmModal] = useState(null);

    const showToast = (type, message) => {
        if (message === undefined) {
            message = type;
            type = 'success';
        }
        setToast({ type, message });
        if (type !== 'loading') {
            setTimeout(() => setToast(null), 4000);
        }
    };

    const savePrintAgent = () => {
        writePrintAgentConfig(localStorage, printAgent);
        setPrintAgent(readPrintAgentConfig(localStorage));
        showToast('success', 'Local print agent settings saved on this device');
    };

    const confirmDelete = async () => {
        if (deleteModal && deleteModal.onConfirm) {
            try {
                showToast('loading', 'Deleting...');
                await deleteModal.onConfirm();
                setDeleteModal(null);
            } catch (err) {
                showToast('error', 'Delete failed');
            }
        }
    };

    // Load initial data
    useEffect(() => {
        if (activeTab === 'Printers') {
            fetchPrinters();
            fetchPosDevices();
            fetchBranches();
        } else if (activeTab === 'AllPrinters') {
            fetchAllPrinters();
            fetchPosDevices();
            fetchBranches();
        }
    }, [activeTab]);

    const getCurrentDeviceId = () => localStorage.getItem('pos_device_id');
    const getCurrentBranchId = () => cashier?.activeBranch?.id || null;

    // Fetch printers strictly isolated to this POS device
    const fetchPrinters = async () => {
        try {
            const currentDeviceId = getCurrentDeviceId();
            const currentBranchId = getCurrentBranchId();
            
            let url = '/api/printers';
            const params = new URLSearchParams();
            if (currentDeviceId) params.append('pos_device_id', currentDeviceId);
            if (currentBranchId) params.append('branch_id', currentBranchId);
            
            if (params.toString()) {
                url += `?${params.toString()}`;
            }

            const res = await fetch(url);
            if (res.ok) setPrintersList(await res.json());
        } catch (err) {
            console.error(err);
        }
    };

    // Fetch all printers across all POS devices and branches
    const fetchAllPrinters = async () => {
        try {
            const res = await fetch('/api/printers');
            if (res.ok) setAllPrintersList(await res.json());
        } catch (err) {
            console.error(err);
        }
    };

    const fetchPosDevices = async () => {
        try {
            const res = await fetch('/api/pos-devices');
            if (res.ok) setPosDevices(await res.json());
        } catch (err) {
            console.error(err);
        }
    };

    const fetchBranches = async () => {
        try {
            const res = await fetch('/api/branches');
            if (res.ok) setBranches(await res.json());
        } catch (err) {
            console.error(err);
        }
    };

    // --- General Settings Handlers ---
    const handleGeneralSettingChange = (key, value) => {
        localStorage.setItem(key, value);
        if (key === 'pos_use_camera') setUseCamera(value === 'true');
        if (key === 'pos_dark_mode') setDarkMode(value);
        if (key === 'pos_home_layout') {
            setHomeLayout(value);
            // Optionally dispatch a custom event to force layout update in ItemsGrid
            window.dispatchEvent(new Event('pos_home_layout_changed'));
        }
    };

    // --- Printers Handlers ---
    const handleAddPrinter = async (e) => {
        e.preventDefault();
        if (!newPrinter.name || !newPrinter.ip_address) {
            showToast('error', 'Please provide a printer name and IP address');
            return;
        }

        try {
            const payload = { ...newPrinter };
            const currentDeviceId = getCurrentDeviceId();
            const currentBranchId = getCurrentBranchId();
            if (currentDeviceId) {
                payload.pos_device_id = currentDeviceId;
            }
            if (currentBranchId) {
                payload.branch_id = currentBranchId;
            }
            if (editingPrinterId) {
                payload.id = editingPrinterId;
            }

            const res = await fetch('/api/printers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                await fetchPrinters();
                setNewPrinter({
                    name: '', type: 'counter', connection_type: 'network', ip_address: '', port: 9100, paper_width: '58mm', pos_device_id: '', auto_print: true
                });
                setEditingPrinterId(null);
                showToast(editingPrinterId ? 'Printer updated successfully' : 'Printer configured successfully');
            } else {
                const data = await res.json();
                showToast('error', data.error || 'Failed to save printer');
            }
        } catch (err) {
            console.error(err);
            showToast('error', 'Failed to save printer');
        }
    };

    // Initiate Copy Ethernet printer flow with confirmation and duplicate checks
    const handleInitiateCopyPrinter = (sourcePrinter) => {
        if (sourcePrinter.connection_type && sourcePrinter.connection_type !== 'network') {
            showToast('error', 'Only Ethernet/Network printers can be copied across devices');
            return;
        }

        // 1. Check if this POS device already has an identical configuration (same IP and port)
        const duplicateConfig = printersList.find(p => 
            (p.ip_address || '').trim() === (sourcePrinter.ip_address || '').trim() &&
            Number(p.port || 9100) === Number(sourcePrinter.port || 9100)
        );

        if (duplicateConfig) {
            showToast('error', `A printer with IP ${sourcePrinter.ip_address}:${sourcePrinter.port || 9100} is already configured on this device ("${duplicateConfig.name}"). Duplicate configuration is not allowed.`);
            return;
        }

        // 2. Check if the name already exists on this POS device
        const nameExists = printersList.some(p => 
            p.name.trim().toLowerCase() === sourcePrinter.name.trim().toLowerCase()
        );

        // Compute a suggested unique name if name exists
        let suggestedName = sourcePrinter.name;
        if (nameExists) {
            let count = 2;
            while (printersList.some(p => p.name.trim().toLowerCase() === `${sourcePrinter.name} (${count})`.toLowerCase())) {
                count++;
            }
            suggestedName = `${sourcePrinter.name} (${count})`;
        }

        // 3. Open prompt confirmation modal
        setCopyConfirmModal({
            sourcePrinter,
            name: suggestedName,
            isNameDuplicate: nameExists,
            originalName: sourcePrinter.name
        });
    };

    // Execute copy with confirmed (or updated) printer name
    const handleExecuteCopy = async () => {
        if (!copyConfirmModal) return;
        const { sourcePrinter, name } = copyConfirmModal;

        const trimmedName = (name || '').trim();
        if (!trimmedName) {
            showToast('error', 'Printer name cannot be empty');
            return;
        }

        // Verify name is unique on this POS device
        const nameConflict = printersList.some(p => 
            p.name.trim().toLowerCase() === trimmedName.toLowerCase()
        );
        if (nameConflict) {
            showToast('error', `A printer named "${trimmedName}" already exists on this device. Please choose a unique name.`);
            return;
        }

        const currentDeviceId = getCurrentDeviceId();
        const currentBranchId = getCurrentBranchId();

        setCopyingPrinterId(sourcePrinter.id);
        try {
            const payload = {
                name: trimmedName,
                type: sourcePrinter.type,
                connection_type: 'network',
                ip_address: sourcePrinter.ip_address,
                port: sourcePrinter.port || 9100,
                paper_width: sourcePrinter.paper_width || '58mm',
                auto_print: sourcePrinter.auto_print === 1 || sourcePrinter.auto_print === true,
                is_active: 1,
                pos_device_id: currentDeviceId,
                branch_id: currentBranchId
            };

            const res = await fetch('/api/printers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                showToast('success', `Copied "${trimmedName}" to this POS device successfully!`);
                setCopyConfirmModal(null);
                await fetchPrinters();
                await fetchAllPrinters();
            } else {
                const data = await res.json();
                showToast('error', data.error || 'Failed to copy printer');
            }
        } catch (err) {
            console.error(err);
            showToast('error', 'Error copying printer configuration');
        } finally {
            setCopyingPrinterId(null);
        }
    };

    const handleEditPrinter = (printer) => {
        setEditingPrinterId(printer.id);
        setNewPrinter({
            name: printer.name || '',
            type: printer.type || 'counter',
            connection_type: printer.connection_type || 'network',
            ip_address: printer.ip_address || '',
            port: printer.port || 9100,
            paper_width: printer.paper_width || '58mm',
            pos_device_id: printer.pos_device_id || '',
            auto_print: printer.auto_print === 1 || printer.auto_print === true
        });
        document.getElementById('printer-form')?.scrollIntoView({ behavior: 'smooth' });
    };

    const handleCancelEditPrinter = () => {
        setEditingPrinterId(null);
        setNewPrinter({
            name: '', type: 'counter', connection_type: 'network', ip_address: '', port: 9100, paper_width: '58mm', pos_device_id: '', auto_print: true
        });
    };

    const handleDeletePrinter = async (id) => {
        setDeleteModal({
            name: 'this printer',
            onConfirm: async () => {
                await fetch(`/api/printers/${id}`, { method: 'DELETE' });
                await fetchPrinters();
                showToast('success', 'Printer removed');
            }
        });
    };

    const handleTestPrinterConnection = async (printer) => {
        setTestingPrinterId(printer.id);
        setTestResults({...testResults, [printer.id]: null});
        try {
            const res = await fetch('/api/printers/test-connection', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ip_address: printer.ip_address, port: printer.port })
            });
            const data = await res.json();
            setTestResults({
                ...testResults,
                [printer.id]: { success: data.success, message: data.success ? 'Connection successful!' : (data.error || 'Connection failed') }
            });
        } catch (err) {
            setTestResults({
                ...testResults,
                [printer.id]: { success: false, message: 'Network error reaching server' }
            });
        } finally {
            setTestingPrinterId(null);
        }
    };

    const handleTestPrint = async (printer) => {
        setTestingPrinterId(printer.id);
        setTestResults({...testResults, [printer.id]: null});
        try {
            const res = await fetch('/api/printers/test-print', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ip_address: printer.ip_address, port: printer.port, paper_width: printer.paper_width })
            });
            const data = await res.json();
            setTestResults({
                ...testResults,
                [printer.id]: { success: data.success, message: data.success ? 'Test print sent!' : (data.error || 'Test print failed') }
            });
        } catch (err) {
            setTestResults({
                ...testResults,
                [printer.id]: { success: false, message: 'Network error reaching server' }
            });
        } finally {
            setTestingPrinterId(null);
        }
    };

    return (
        <div className="flex-1 flex flex-col h-full bg-[#1e1e1e] overflow-hidden">
            {/* Header */}
            <div className="h-16 px-6 border-b border-white/10 flex items-center justify-between shrink-0 bg-charcoal/40">
                <div className="flex items-center gap-3">
                    {onBack && (
                        <button 
                            onClick={onBack}
                            className="p-1.5 -ml-2 text-gray-400 hover:text-white rounded-md hover:bg-white/5 transition-colors"
                            title="Back to Sales"
                        >
                            <ArrowLeft size={20} />
                        </button>
                    )}
                    <button 
                        onClick={onMenuClick}
                        className="text-gray-400 hover:text-white transition-colors"
                        title="Main Menu"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
                    </button>
                    <h2 className="text-xl font-bold text-white tracking-wider">Settings</h2>
                </div>
            </div>

            {/* Content area with internal sidebar */}
            <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
                {/* Settings Sidebar (Horizontal on mobile, vertical on desktop) */}
                <div className="w-full md:w-64 border-b md:border-b-0 md:border-r border-white/10 bg-charcoal/20 flex flex-row md:flex-col p-2 md:p-4 shrink-0 overflow-x-auto md:overflow-y-auto gap-1 md:gap-0 custom-scrollbar">
                    <div className="hidden md:block font-bold text-xs text-gray-500 uppercase tracking-widest mb-3 px-3">Device Settings</div>
                    
                    <button
                        onClick={() => setActiveTab('General')}
                        className={`flex items-center gap-2 md:gap-3 px-3.5 md:px-4 py-2 md:py-3 rounded-xl md:rounded-lg text-xs md:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeTab === 'General' ? 'bg-butterscotch/15 text-butterscotch font-bold' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                    >
                        <Settings size={16} />
                        General
                    </button>
                    
                    <button
                        onClick={() => setActiveTab('Printers')}
                        className={`flex items-center gap-2 md:gap-3 px-3.5 md:px-4 py-2 md:py-3 rounded-xl md:rounded-lg text-xs md:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeTab === 'Printers' ? 'bg-butterscotch/15 text-butterscotch font-bold' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                    >
                        <Printer size={16} />
                        My Printers
                    </button>

                    <button
                        onClick={() => setActiveTab('AllPrinters')}
                        className={`flex items-center gap-2 md:gap-3 px-3.5 md:px-4 py-2 md:py-3 rounded-xl md:rounded-lg text-xs md:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${activeTab === 'AllPrinters' ? 'bg-butterscotch/15 text-butterscotch font-bold' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                    >
                        <Layers size={16} />
                        All Printers
                    </button>
                </div>

                {/* Main Settings Panel */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 custom-scrollbar w-full min-w-0">
                    
                    {/* --- GENERAL TAB --- */}
                    {activeTab === 'General' && (
                        <div className="max-w-2xl">
                            <h3 className="text-2xl font-bold text-white mb-6 pb-4 border-b border-white/10 flex items-center gap-3">
                                <Settings className="text-butterscotch" size={28} />
                                General Settings
                            </h3>

                            <div className="space-y-6">
                                {/* Barcode Scanner */}
                                <div className="p-5 glass-card rounded-xl border border-white/5 flex items-center justify-between">
                                    <div>
                                        <div className="font-bold text-white text-base">Use Camera to Scan Barcodes</div>
                                        <div className="text-sm text-gray-400 mt-1">Enable device camera for fast item scanning during checkout.</div>
                                    </div>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input 
                                            type="checkbox" 
                                            checked={useCamera}
                                            onChange={(e) => handleGeneralSettingChange('pos_use_camera', e.target.checked ? 'true' : 'false')}
                                            className="sr-only peer" 
                                        />
                                        <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-butterscotch"></div>
                                    </label>
                                </div>

                                {/* Dark Mode */}
                                <div className="p-5 glass-card rounded-xl border border-white/5 flex items-center justify-between">
                                    <div>
                                        <div className="font-bold text-white text-base">Dark Mode</div>
                                        <div className="text-sm text-gray-400 mt-1">Choose the appearance of the POS interface.</div>
                                    </div>
                                    <select 
                                        value={darkMode}
                                        onChange={(e) => handleGeneralSettingChange('pos_dark_mode', e.target.value)}
                                        className="bg-black/30 border border-white/10 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-butterscotch text-sm"
                                    >
                                        <option value="system">System Default</option>
                                        <option value="on">On (Dark)</option>
                                        <option value="off">Off (Light)</option>
                                    </select>
                                </div>

                                {/* Home Screen Layout */}
                                <div className="p-5 glass-card rounded-xl border border-white/5">
                                    <div className="font-bold text-white text-base mb-1">Home Screen Item Layout</div>
                                    <div className="text-sm text-gray-400 mb-4">Choose how items are displayed on the main POS screen.</div>
                                    
                                    <div className="grid grid-cols-2 gap-4">
                                        <button 
                                            onClick={() => handleGeneralSettingChange('pos_home_layout', 'grid')}
                                            className={`p-4 rounded-xl border flex flex-col items-center justify-center gap-3 transition-colors ${homeLayout === 'grid' ? 'bg-butterscotch/10 border-butterscotch text-butterscotch' : 'bg-black/20 border-white/5 text-gray-400 hover:bg-black/40 hover:text-white'}`}
                                        >
                                            <LayoutGrid size={32} />
                                            <span className="font-medium text-sm">Grid View</span>
                                        </button>
                                        
                                        <button 
                                            onClick={() => handleGeneralSettingChange('pos_home_layout', 'list')}
                                            className={`p-4 rounded-xl border flex flex-col items-center justify-center gap-3 transition-colors ${homeLayout === 'list' ? 'bg-butterscotch/10 border-butterscotch text-butterscotch' : 'bg-black/20 border-white/5 text-gray-400 hover:bg-black/40 hover:text-white'}`}
                                        >
                                            <List size={32} />
                                            <span className="font-medium text-sm">List View</span>
                                        </button>
                                    </div>
                                </div>

                            </div>
                        </div>
                    )}

                    {/* --- PRINTERS TAB --- */}
                    {activeTab === 'Printers' && (
                        <div className="max-w-4xl">
                            <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/10">
                                <div>
                                    <h3 className="text-2xl font-bold text-white flex items-center gap-3">
                                        <Printer className="text-butterscotch" size={28} />
                                        IP Network Printers
                                    </h3>
                                    <p className="text-sm text-gray-400 mt-2">
                                        Configure dedicated IP addresses for your <strong>Kitchen Printer</strong> and <strong>Counter Printer</strong>. Settings persist locally and stay connected automatically.
                                    </p>
                                </div>
                                <button 
                                    onClick={fetchPrinters}
                                    className="p-2.5 bg-white/5 hover:bg-white/10 text-gray-300 rounded-lg transition-colors flex items-center gap-2 text-sm font-semibold"
                                    title="Refresh Status"
                                >
                                    <RefreshCw size={16} /> Refresh
                                </button>
                            </div>

                            <div className="glass-card p-5 rounded-xl mb-6 border border-butterscotch/20">
                                <h4 className="font-bold text-white text-sm uppercase tracking-wider">Restaurant Print Agent</h4>
                                <p className="text-xs text-gray-400 mt-1 mb-4">Required for secure printing from the hosted POS to printers on this restaurant network.</p>
                                <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3 items-end">
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Agent address</label>
                                        <input value={printAgent.url} onChange={(e) => setPrintAgent({...printAgent, url: e.target.value})} className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-3 text-white text-sm" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Agent token</label>
                                        <input type="password" value={printAgent.token} onChange={(e) => setPrintAgent({...printAgent, token: e.target.value})} className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-3 text-white text-sm" placeholder="Token from the local agent" />
                                    </div>
                                    <button type="button" onClick={savePrintAgent} className="px-5 py-3 rounded-lg bg-butterscotch text-black font-bold text-sm">Save Agent</button>
                                </div>
                            </div>

                            {/* Add / Edit Printer Form */}
                            <form id="printer-form" onSubmit={handleAddPrinter} className="glass-card p-6 rounded-xl mb-8 space-y-5">
                                <h4 className="font-bold text-white text-base uppercase tracking-wider mb-2">{editingPrinterId ? 'Edit IP Printer' : 'Add / Configure IP Printer'}</h4>
                                
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                                    <div>
                                        <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Printer Name *</label>
                                        <input 
                                            type="text" 
                                            value={newPrinter.name}
                                            onChange={(e) => setNewPrinter({...newPrinter, name: e.target.value})}
                                            placeholder="e.g. Kitchen Line 1 or Front Counter"
                                            className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-butterscotch placeholder-gray-600 text-sm"
                                            required
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Printer Role / Type *</label>
                                        <select 
                                            value={newPrinter.type}
                                            onChange={(e) => setNewPrinter({...newPrinter, type: e.target.value})}
                                            className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-butterscotch text-sm"
                                        >
                                            <option value="counter" className="text-gray-900">Counter Printer (Receipts & Invoices)</option>
                                            <option value="kitchen" className="text-gray-900">Kitchen Printer (Order Tickets & KOT)</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Connection Type *</label>
                                        <select 
                                            value={newPrinter.connection_type}
                                            onChange={(e) => setNewPrinter({...newPrinter, connection_type: e.target.value, ip_address: e.target.value !== 'network' ? 'local_device' : ''})}
                                            className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-butterscotch text-sm"
                                        >
                                            <option value="network" className="text-gray-900">Network (Ethernet/WiFi)</option>
                                            <option value="bluetooth" className="text-gray-900">Bluetooth (Paired to this tablet)</option>
                                            <option value="usb" className="text-gray-900">USB (Plugged into this tablet)</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                                    {newPrinter.connection_type === 'network' ? (
                                        <>
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Printer Static IP Address *</label>
                                                <input 
                                                    type="text" 
                                                    value={newPrinter.ip_address}
                                                    onChange={(e) => setNewPrinter({...newPrinter, ip_address: e.target.value})}
                                                    placeholder="e.g. 192.168.1.200"
                                                    className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-butterscotch placeholder-gray-600 font-mono text-sm"
                                                    required
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Port (Standard RAW: 9100)</label>
                                                <input 
                                                    type="number" 
                                                    value={newPrinter.port}
                                                    onChange={(e) => setNewPrinter({...newPrinter, port: parseInt(e.target.value, 10) || 9100})}
                                                    placeholder="9100"
                                                    className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-butterscotch font-mono text-sm"
                                                />
                                            </div>
                                        </>
                                    ) : (
                                        <div className="md:col-span-2">
                                            <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Device Pairing</label>
                                            <button 
                                                type="button"
                                                onClick={async () => {
                                                    try {
                                                        if (newPrinter.connection_type === 'bluetooth') {
                                                            const device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb'] });
                                                            setNewPrinter({...newPrinter, ip_address: device.id, name: device.name || newPrinter.name || 'Bluetooth Printer'});
                                                            showToast('success', 'Bluetooth device paired: ' + (device.name || 'Unknown'));
                                                        } else if (newPrinter.connection_type === 'usb') {
                                                            const device = await navigator.usb.requestDevice({ filters: [] });
                                                            setNewPrinter({...newPrinter, ip_address: device.serialNumber || 'usb_device', name: device.productName || newPrinter.name || 'USB Printer'});
                                                            showToast('success', 'USB device paired: ' + (device.productName || 'Unknown'));
                                                        }
                                                    } catch(err) {
                                                        console.error(err);
                                                        showToast('error', 'Pairing cancelled or failed');
                                                    }
                                                }}
                                                className="w-full bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded-lg px-4 py-3 font-bold transition-colors flex items-center justify-center gap-2 text-sm"
                                            >
                                                {newPrinter.connection_type === 'bluetooth' ? 'Pair Bluetooth Printer' : 'Pair USB Printer'}
                                            </button>
                                            {newPrinter.ip_address && newPrinter.ip_address !== 'local_device' && (
                                                <div className="mt-2 text-xs text-emerald-400 flex items-center gap-1"><CheckCircle size={12}/> Device linked: {newPrinter.ip_address.substring(0, 15)}...</div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div className="flex justify-between items-center pt-2">
                                    <label className="flex items-center gap-3 cursor-pointer text-sm text-gray-300">
                                        <input 
                                            type="checkbox"
                                            checked={newPrinter.auto_print}
                                            onChange={(e) => setNewPrinter({...newPrinter, auto_print: e.target.checked})}
                                            className="accent-butterscotch w-4 h-4 rounded cursor-pointer"
                                        />
                                        <span>Automatically print on new order completion</span>
                                    </label>

                                    <div className="flex justify-end gap-3">
                                        {editingPrinterId && (
                                            <button 
                                                type="button"
                                                onClick={handleCancelEditPrinter}
                                                className="bg-white/5 hover:bg-white/10 text-white font-bold px-6 py-3 rounded-xl transition-colors border border-white/10 text-sm"
                                            >
                                                Cancel
                                            </button>
                                        )}
                                        <button 
                                            type="submit" 
                                            className="bg-butterscotch hover:bg-butterscotch/90 text-charcoal font-bold px-8 py-3 rounded-xl transition-colors shadow-lg shadow-butterscotch/20 text-sm"
                                        >
                                            {editingPrinterId ? 'Update Printer' : 'Save Printer'}
                                        </button>
                                    </div>
                                </div>
                            </form>

                            {/* Active Printers List */}
                            <div className="space-y-4">
                                <h4 className="font-bold text-gray-300 text-sm uppercase tracking-wider">Connected Printers</h4>
                                {printersList.map(printer => {
                                    const result = testResults[printer.id];
                                    const isTesting = testingPrinterId === printer.id;
                                    return (
                                        <div key={printer.id} className="p-5 glass-card rounded-xl border border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                            <div className="flex items-start gap-4">
                                                <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${printer.type === 'kitchen' ? 'bg-orange-500/10 text-orange-400 border border-orange-500/20' : 'bg-butterscotch/10 text-butterscotch border border-butterscotch/20'}`}>
                                                    <Printer size={24} />
                                                </div>
                                                <div>
                                                    <div className="flex items-center gap-3">
                                                        <h5 className="font-bold text-white text-lg">{printer.name}</h5>
                                                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${printer.type === 'kitchen' ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30' : 'bg-butterscotch/20 text-butterscotch border border-butterscotch/30'}`}>
                                                            {printer.type === 'kitchen' ? 'Kitchen (KOT)' : 'Counter (Receipt)'}
                                                        </span>
                                                        <span className="text-xs text-gray-500 bg-white/5 px-2 py-0.5 rounded border border-white/5">
                                                            {printer.paper_width}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-4 text-xs text-gray-400 mt-2 font-mono">
                                                        <span className="flex items-center gap-1.5 text-gray-300">
                                                            {printer.connection_type === 'network' ? (
                                                                <><Wifi size={13} className="text-butterscotch" /> {printer.ip_address}:{printer.port}</>
                                                            ) : printer.connection_type === 'bluetooth' ? (
                                                                <><span className="text-blue-400 font-bold">Bluetooth</span> {printer.ip_address.substring(0,8)}...</>
                                                            ) : (
                                                                <><span className="text-gray-400 font-bold">USB</span> {printer.ip_address.substring(0,8)}...</>
                                                            )}
                                                        </span>
                                                        <span className={printer.auto_print ? "text-emerald-400" : "text-gray-500"}>
                                                            {printer.auto_print ? 'Auto-print Enabled' : 'Manual print only'}
                                                        </span>
                                                    </div>
                                                    {result && (
                                                        <div className={`mt-2 text-xs flex items-center gap-1.5 ${result.success ? 'text-emerald-400' : 'text-red-400'}`}>
                                                            {result.success ? <CheckCircle size={13} /> : <AlertTriangle size={13} />}
                                                            <span>{result.message}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                                <button 
                                                    disabled={isTesting}
                                                    onClick={() => handleTestPrinterConnection(printer)}
                                                    className="px-3 py-2 bg-white/5 hover:bg-white/10 text-gray-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                                                >
                                                    {isTesting ? <Loader2 size={13} className="animate-spin" /> : <Wifi size={13} />}
                                                    Ping IP
                                                </button>
                                                <button 
                                                    disabled={isTesting}
                                                    onClick={() => handleTestPrint(printer)}
                                                    className="px-3.5 py-2 bg-butterscotch/10 hover:bg-butterscotch/20 text-butterscotch rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors disabled:opacity-50"
                                                >
                                                    {isTesting ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
                                                    Test Print
                                                </button>
                                                <button 
                                                    onClick={() => handleEditPrinter(printer)}
                                                    className="px-3.5 py-2 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                                                >
                                                    <Edit3 size={16} />
                                                </button>
                                                <button 
                                                    onClick={() => handleDeletePrinter(printer.id)}
                                                    className="p-2 text-red-400 hover:text-red-300 bg-red-500/10 rounded-lg transition-colors"
                                                    title="Delete printer"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}

                                {printersList.length === 0 && (
                                    <div className="text-center p-8 border border-dashed border-white/20 rounded-xl text-gray-500">
                                        No thermal IP printers configured for this POS device yet. Add your printer above or view and copy from <strong>All Printers</strong>.
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* --- ALL PRINTERS TAB (GLOBAL VIEW WITH COPY FEATURE) --- */}
                    {activeTab === 'AllPrinters' && (
                        <div className="max-w-4xl">
                            <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/10">
                                <div>
                                    <h3 className="text-2xl font-bold text-white flex items-center gap-3">
                                        <Layers className="text-butterscotch" size={28} />
                                        All System Printers
                                    </h3>
                                    <p className="text-sm text-gray-400 mt-2">
                                        View all printers configured across branches and POS devices. You can click <strong>Copy Printer</strong> to instantly clone any Ethernet/Network printer configuration to this current POS device.
                                    </p>
                                </div>
                                <button 
                                    onClick={fetchAllPrinters}
                                    className="p-2.5 bg-white/5 hover:bg-white/10 text-gray-300 rounded-lg transition-colors flex items-center gap-2 text-sm font-semibold"
                                    title="Refresh List"
                                >
                                    <RefreshCw size={16} /> Refresh
                                </button>
                            </div>

                            <div className="space-y-4">
                                {allPrintersList.map(printer => {
                                    const isEthernet = !printer.connection_type || printer.connection_type === 'network';
                                    const isCurrentDevice = String(printer.pos_device_id || '') === String(getCurrentDeviceId() || '');
                                    const isCopying = copyingPrinterId === printer.id;
                                    const branchLabel = printer.branch_name || (branches.find(b => b.id === printer.branch_id)?.name) || 'All Branches';
                                    const deviceLabel = printer.pos_device_name || (posDevices.find(d => d.id === printer.pos_device_id)?.device_name) || (printer.pos_device_id ? `Device #${printer.pos_device_id}` : 'All Devices');

                                    return (
                                        <div key={printer.id} className="p-5 glass-card rounded-xl border border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                            <div className="flex items-start gap-4">
                                                <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${printer.type === 'kitchen' ? 'bg-orange-500/10 text-orange-400 border border-orange-500/20' : 'bg-butterscotch/10 text-butterscotch border border-butterscotch/20'}`}>
                                                    <Printer size={24} />
                                                </div>
                                                <div>
                                                    <div className="flex items-center gap-3 flex-wrap">
                                                        <h5 className="font-bold text-white text-lg">{printer.name}</h5>
                                                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${printer.type === 'kitchen' ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30' : 'bg-butterscotch/20 text-butterscotch border border-butterscotch/30'}`}>
                                                            {printer.type === 'kitchen' ? 'Kitchen (KOT)' : 'Counter (Receipt)'}
                                                        </span>
                                                        <span className="text-xs text-gray-500 bg-white/5 px-2 py-0.5 rounded border border-white/5">
                                                            {printer.paper_width}
                                                        </span>
                                                        {isCurrentDevice && (
                                                            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full uppercase tracking-wider">
                                                                This Device
                                                            </span>
                                                        )}
                                                    </div>

                                                    {/* Branch & Device indicators */}
                                                    <div className="flex items-center gap-3 text-xs text-gray-400 mt-2 flex-wrap">
                                                        <span className="flex items-center gap-1 bg-white/5 px-2 py-0.5 rounded text-gray-300">
                                                            <Store size={12} className="text-butterscotch" /> Branch: <strong className="text-white">{branchLabel}</strong>
                                                        </span>
                                                        <span className="flex items-center gap-1 bg-white/5 px-2 py-0.5 rounded text-gray-300">
                                                            <Monitor size={12} className="text-blue-400" /> POS: <strong className="text-white">{deviceLabel}</strong>
                                                        </span>
                                                    </div>

                                                    <div className="flex items-center gap-4 text-xs text-gray-400 mt-2 font-mono">
                                                        <span className="flex items-center gap-1.5 text-gray-300">
                                                            {isEthernet ? (
                                                                <><Wifi size={13} className="text-butterscotch" /> {printer.ip_address}:{printer.port}</>
                                                            ) : printer.connection_type === 'bluetooth' ? (
                                                                <span className="text-blue-400">Bluetooth (Local Device Only)</span>
                                                            ) : (
                                                                <span className="text-purple-400">USB (Local Device Only)</span>
                                                            )}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                                {isEthernet ? (
                                                    <button 
                                                        disabled={isCopying || isCurrentDevice}
                                                        onClick={() => handleInitiateCopyPrinter(printer)}
                                                        className={`px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all ${isCurrentDevice ? 'bg-white/5 text-gray-500 cursor-not-allowed' : 'bg-butterscotch hover:bg-butterscotch/90 text-charcoal shadow-[0_0_15px_rgba(251,189,5,0.2)]'}`}
                                                        title={isCurrentDevice ? 'Already configured on this POS device' : 'Copy this printer configuration to current POS device'}
                                                    >
                                                        {isCopying ? (
                                                            <Loader2 size={14} className="animate-spin" />
                                                        ) : (
                                                            <Copy size={14} />
                                                        )}
                                                        {isCurrentDevice ? 'Current Device' : 'Copy Printer'}
                                                    </button>
                                                ) : (
                                                    <div className="px-3 py-1.5 bg-white/5 text-gray-500 rounded-lg text-xs font-medium border border-white/5" title="Bluetooth and USB printers are physically attached to that device and cannot be copied over network.">
                                                        Not copyable ({printer.connection_type})
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}

                                {allPrintersList.length === 0 && (
                                    <div className="text-center p-8 border border-dashed border-white/20 rounded-xl text-gray-500">
                                        No printers configured in the system yet.
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Copy Printer Confirmation & Rename Modal */}
            {copyConfirmModal && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
                    <div className="bg-charcoal border border-white/10 rounded-2xl w-full max-w-lg p-6 shadow-2xl animate-fade-in-up space-y-5">
                        <div className="flex items-center gap-3 text-butterscotch border-b border-white/10 pb-4">
                            <div className="p-2.5 bg-butterscotch/10 rounded-xl">
                                <Copy size={22} />
                            </div>
                            <div>
                                <h3 className="text-lg font-bold text-white">Copy Printer to this POS Device</h3>
                                <p className="text-xs text-gray-400">Clone Ethernet printer configuration to Device #{getCurrentDeviceId() || 'Default'}</p>
                            </div>
                        </div>

                        {/* Printer info summary */}
                        <div className="bg-black/40 p-4 rounded-xl border border-white/5 space-y-2.5 text-xs">
                            <div className="flex justify-between items-center">
                                <span className="text-gray-400">Role / Type:</span>
                                <span className="text-white font-bold uppercase tracking-wider">{copyConfirmModal.sourcePrinter.type === 'kitchen' ? 'Kitchen (KOT)' : 'Counter (Receipt)'}</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-gray-400">IP & Port:</span>
                                <span className="font-mono text-butterscotch font-bold">{copyConfirmModal.sourcePrinter.ip_address}:{copyConfirmModal.sourcePrinter.port || 9100}</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-gray-400">Paper Width:</span>
                                <span className="text-gray-300 font-medium">{copyConfirmModal.sourcePrinter.paper_width || '58mm'}</span>
                            </div>
                        </div>

                        {/* Duplicate Name Prompt / Input */}
                        {copyConfirmModal.isNameDuplicate && (
                            <div className="p-3.5 bg-butterscotch/10 border border-butterscotch/30 rounded-xl flex items-start gap-3">
                                <AlertTriangle size={18} className="text-butterscotch shrink-0 mt-0.5" />
                                <div className="text-xs text-gray-300 leading-relaxed">
                                    A printer named <strong className="text-white">"{copyConfirmModal.originalName}"</strong> already exists on this POS device. Please give this copied printer a distinct name below.
                                </div>
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-semibold text-gray-300 mb-2 uppercase tracking-wider">
                                Printer Name on this POS Device *
                            </label>
                            <input 
                                type="text"
                                autoFocus
                                value={copyConfirmModal.name}
                                onChange={(e) => setCopyConfirmModal({ ...copyConfirmModal, name: e.target.value })}
                                placeholder="Enter unique printer name"
                                className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-butterscotch placeholder-gray-600 transition-colors"
                            />
                        </div>

                        <div className="text-xs text-gray-400">
                            Are you sure you want to copy this printer to this POS device?
                        </div>

                        <div className="flex justify-end gap-3 pt-2">
                            <button 
                                onClick={() => setCopyConfirmModal(null)} 
                                className="px-5 py-2.5 rounded-xl text-gray-400 hover:text-white hover:bg-white/5 transition-colors text-sm font-semibold"
                            >
                                Cancel
                            </button>
                            <button 
                                onClick={handleExecuteCopy} 
                                disabled={!copyConfirmModal.name.trim() || copyingPrinterId}
                                className="px-6 py-2.5 rounded-xl bg-butterscotch hover:bg-butterscotch/90 text-charcoal font-bold transition-all shadow-[0_0_15px_rgba(251,189,5,0.2)] text-sm flex items-center gap-2 disabled:opacity-50"
                            >
                                {copyingPrinterId ? <Loader2 size={16} className="animate-spin" /> : <Copy size={16} />}
                                Confirm & Copy
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Modal */}
            {deleteModal && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center animate-fade-in p-4">
                    <div className="bg-charcoal border border-white/10 rounded-2xl w-full max-w-md p-6 shadow-2xl animate-fade-in-up">
                        <div className="flex items-center gap-4 mb-4 text-red-400">
                            <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-full">
                                <AlertTriangle size={24} />
                            </div>
                            <h3 className="text-xl font-bold text-white">Delete Item</h3>
                        </div>
                        <p className="text-gray-400 mb-6 text-sm">
                            Are you sure you want to delete <span className="text-white font-semibold">{deleteModal.name}</span>? This action cannot be undone.
                        </p>
                        <div className="flex justify-end gap-3">
                            <button onClick={() => setDeleteModal(null)} className="px-5 py-2.5 rounded-xl text-white font-medium hover:bg-white/10 transition-colors text-sm">Cancel</button>
                            <button onClick={confirmDelete} className="px-5 py-2.5 rounded-xl bg-red-500 text-white font-bold hover:bg-red-600 transition-colors shadow-[0_0_15px_rgba(239,68,68,0.3)] text-sm">Delete</button>
                        </div>
                    </div>
                </div>
            )}

            {toast && (
                <div className={`fixed bottom-8 right-8 z-50 p-4 rounded-xl shadow-2xl flex items-center gap-3 animate-fade-in-up border glass-panel ${toast.type === 'success' ? 'bg-[#1a2e1f] border-green-500/30 text-green-400' : toast.type === 'error' ? 'bg-[#2e1a1a] border-red-500/30 text-red-400' : 'bg-charcoal border-butterscotch/30 text-butterscotch'}`}>
                    {toast.type === 'success' ? <CheckCircle size={20} /> : toast.type === 'error' ? <AlertTriangle size={20} /> : <Loader2 size={20} className="animate-spin" />}
                    <span className="font-medium text-sm">{toast.message}</span>
                </div>
            )}
        </div>
    );
}
