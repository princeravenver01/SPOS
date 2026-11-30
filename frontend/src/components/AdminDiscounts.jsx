import React, { useState, useEffect } from 'react';
import { Receipt, Plus, Trash2, Edit2, ShieldAlert, CheckCircle, Loader2, AlertTriangle, Store, ArrowLeft, Copy } from 'lucide-react';
import AdminLayout from './AdminLayout';

export default function AdminDiscounts() {
    const [discounts, setDiscounts] = useState([]);
    const [branches, setBranches] = useState([]);
    const [managingBranchId, setManagingBranchId] = useState(null);

    const [isAdding, setIsAdding] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [newDiscount, setNewDiscount] = useState({
        name: '', type: 'percentage', value: '', restricted: false
    });

    // Toast and Modal State
    const [toast, setToast] = useState(null);
    const [deleteModal, setDeleteModal] = useState(null);
    const [copyModal, setCopyModal] = useState(null); // { discount, targetBranchId }

    const showToast = (type, message) => {
        setToast({ type, message });
        if (type !== 'loading') {
            setTimeout(() => setToast(null), 4000);
        }
    };

    useEffect(() => {
        fetchBranches();
    }, []);

    useEffect(() => {
        if (managingBranchId) {
            fetchDiscounts(managingBranchId);
        } else {
            setDiscounts([]);
        }
    }, [managingBranchId]);

    const fetchBranches = async () => {
        try {
            const res = await fetch('/api/branches');
            const data = await res.json();
            setBranches(data);
        } catch (err) {
            console.error('Failed to fetch branches', err);
        }
    };

    const fetchDiscounts = async (branchId) => {
        if (!branchId) return;
        try {
            const res = await fetch(`/api/discounts?branch_id=${branchId}`);
            const data = await res.json();
            setDiscounts(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error('Failed to fetch discounts', err);
            setDiscounts([]);
        }
    };

    const handleSave = async (e) => {
        e.preventDefault();
        
        const discountToSave = {
            ...newDiscount,
            value: parseFloat(newDiscount.value) || 0,
            branch_id: managingBranchId
        };

        try {
            showToast('loading', 'Saving discount...');
            if (editingId) {
                await fetch(`/api/discounts/${editingId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(discountToSave)
                });
            } else {
                await fetch('/api/discounts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(discountToSave)
                });
            }
            fetchDiscounts(managingBranchId);
            setIsAdding(false);
            setEditingId(null);
            setNewDiscount({ name: '', type: 'percentage', value: '', restricted: false });
            showToast('success', 'Discount saved successfully!');
        } catch (err) {
            console.error(err);
            showToast('error', 'Failed to save discount');
        }
    };

    const confirmDelete = async () => {
        try {
            showToast('loading', 'Deleting discount...');
            await fetch(`/api/discounts/${deleteModal.id}`, { method: 'DELETE' });
            fetchDiscounts(managingBranchId);
            setDeleteModal(null);
            showToast('success', 'Discount deleted successfully!');
        } catch (err) {
            console.error(err);
            showToast('error', 'Failed to delete discount.');
        }
    };

    const handleOpenCopy = (discount) => {
        const otherBranches = branches.filter(b => b.id !== managingBranchId);
        setCopyModal({
            discount,
            targetBranchId: otherBranches.length > 0 ? String(otherBranches[0].id) : ''
        });
    };

    const confirmCopy = async () => {
        if (!copyModal?.targetBranchId) {
            showToast('error', 'Please select a target branch.');
            return;
        }

        try {
            showToast('loading', 'Copying discount...');
            const res = await fetch(`/api/discounts/${copyModal.discount.id}/copy`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ target_branch_id: copyModal.targetBranchId })
            });

            const data = await res.json();
            if (!res.ok) {
                showToast('error', data.error || 'Failed to copy discount.');
                return;
            }

            const targetBranchName = branches.find(b => b.id === Number(copyModal.targetBranchId))?.name || 'target branch';
            setCopyModal(null);
            showToast('success', `Discount successfully copied to ${targetBranchName}!`);
        } catch (err) {
            console.error(err);
            showToast('error', 'Network error copying discount.');
        }
    };

    const handleEdit = (discount) => {
        setEditingId(discount.id);
        setNewDiscount({
            name: discount.name,
            type: discount.type,
            value: discount.value,
            restricted: !!discount.restricted
        });
        setIsAdding(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleCancel = () => {
        setIsAdding(false);
        setEditingId(null);
        setNewDiscount({ name: '', type: 'percentage', value: '', restricted: false });
    };

    return (
        <AdminLayout>
            <div className="flex flex-col h-full">
                {!managingBranchId ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 max-w-4xl mx-auto w-full animate-fade-in-up">
                        <div className="w-16 h-16 rounded-full bg-butterscotch/20 flex items-center justify-center mb-6">
                            <Store size={32} className="text-butterscotch" />
                        </div>
                        <h2 className="text-3xl font-bold text-white mb-3">Select Branch to Manage Discounts</h2>
                        <p className="text-gray-400 mb-8 text-center max-w-lg">Choose a branch to view, add, or edit its specific discounts.</p>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 w-full">
                            {branches.map(branch => (
                                <button
                                    key={branch.id}
                                    onClick={() => setManagingBranchId(branch.id)}
                                    className="glass-card p-6 rounded-2xl hover:border-butterscotch transition-all group text-left flex flex-col items-start gap-3"
                                >
                                    <div className="p-3 rounded-lg bg-charcoal group-hover:bg-butterscotch/20 transition-colors">
                                        <Store size={24} className="text-gray-400 group-hover:text-butterscotch transition-colors" />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-bold text-white group-hover:text-butterscotch transition-colors">{branch.name}</h3>
                                        <p className="text-sm text-gray-500 mt-1 line-clamp-2">{branch.address}</p>
                                    </div>
                                </button>
                            ))}
                            {branches.length === 0 && (
                                <div className="col-span-full text-center p-8 border border-dashed border-white/20 rounded-xl text-gray-500">
                                    No branches configured. Please add a branch in Settings first.
                                </div>
                            )}
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="flex items-end justify-between mb-8">
                            <div>
                                <button 
                                    onClick={() => { setManagingBranchId(null); handleCancel(); }}
                                    className="text-butterscotch hover:text-white flex items-center gap-2 text-sm font-bold mb-4 transition-colors"
                                >
                                    <ArrowLeft size={16} /> Back to Branch Selection
                                </button>
                                <h2 className="text-3xl font-bold text-white mb-2 flex items-center gap-3">
                                    Discounts <span className="text-sm font-normal text-gray-400 bg-black/30 px-3 py-1 rounded-full border border-white/5">{branches.find(b => b.id === managingBranchId)?.name}</span>
                                </h2>
                                <p className="text-sm text-gray-400">Create percentage or fixed deductions to apply at checkout for this branch.</p>
                            </div>
                            {!isAdding && (
                                <button 
                                    onClick={() => setIsAdding(true)}
                                    className="bg-butterscotch hover:bg-butterscotch/90 text-charcoal font-bold px-6 py-3 rounded-xl transition-colors shadow-[0_0_15px_rgba(251,189,5,0.2)] flex items-center gap-2"
                                >
                                    <Plus size={20} /> Add Discount
                                </button>
                            )}
                        </div>

                        <div className="flex-1 overflow-y-auto">
                            {isAdding && (
                                <div className="mb-8 p-8 glass-card rounded-2xl border border-charcoal-light animate-fade-in-up">
                                    <h3 className="text-xl font-bold text-white mb-6 pb-4 border-b border-white/10 flex items-center gap-2">
                                        <Receipt size={20} className="text-butterscotch" /> {editingId ? 'Edit Discount' : 'New Discount'}
                                    </h3>
                                    
                                    <form onSubmit={handleSave}>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Discount Name *</label>
                                                <input required type="text" value={newDiscount.name} onChange={e => setNewDiscount({...newDiscount, name: e.target.value})} className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-butterscotch transition-colors" placeholder="e.g. Senior Citizen" />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Discount Type</label>
                                                <select value={newDiscount.type} onChange={e => setNewDiscount({...newDiscount, type: e.target.value})} className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-butterscotch transition-colors appearance-none">
                                                    <option value="percentage" className="text-gray-900">Percentage (%)</option>
                                                    <option value="amount" className="text-gray-900">Fixed Amount (PHP)</option>
                                                </select>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8 items-start">
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Value *</label>
                                                <div className="relative">
                                                    <input required type="number" step="0.01" value={newDiscount.value} onChange={e => setNewDiscount({...newDiscount, value: e.target.value})} className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-butterscotch transition-colors pr-12" placeholder={newDiscount.type === 'percentage' ? "e.g. 15" : "e.g. 100.00"} />
                                                    <span className="absolute right-4 top-3 text-gray-400 font-bold">
                                                        {newDiscount.type === 'percentage' ? '%' : 'PHP'}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="bg-black/20 p-4 rounded-xl border border-white/5 flex items-center justify-between">
                                                <div>
                                                    <p className="font-bold text-white flex items-center gap-2">
                                                        Restricted Access
                                                        {newDiscount.restricted && <ShieldAlert size={16} className="text-butterscotch" />}
                                                    </p>
                                                    <p className="text-xs text-gray-400 max-w-xs mt-1">Only employees with appropriate access rights can apply this discount.</p>
                                                </div>
                                                <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
                                                    <input type="checkbox" className="sr-only peer" checked={newDiscount.restricted} onChange={e => setNewDiscount({...newDiscount, restricted: e.target.checked})} />
                                                    <div className="w-11 h-6 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-butterscotch"></div>
                                                </label>
                                            </div>
                                        </div>

                                        <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
                                            <button type="button" onClick={handleCancel} className="bg-white/5 hover:bg-white/10 text-white font-bold px-6 py-3 rounded-xl transition-colors border border-white/10">
                                                Cancel
                                            </button>
                                            <button type="submit" className="bg-butterscotch hover:bg-butterscotch/90 text-charcoal font-bold px-8 py-3 rounded-xl transition-colors shadow-[0_0_15px_rgba(251,189,5,0.2)]">
                                                {editingId ? 'Update Discount' : 'Save Discount'}
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {discounts.map(disc => (
                                    <div key={disc.id} className="glass-card p-6 rounded-2xl border border-white/5 hover:border-white/10 transition-colors flex flex-col justify-between">
                                        <div>
                                            <div className="flex justify-between items-start mb-2">
                                                <h4 className="text-xl font-bold text-white flex items-center gap-2">
                                                    <Receipt size={20} className={disc.restricted ? "text-red-400" : "text-green-400"} />
                                                    {disc.name}
                                                </h4>
                                                {disc.restricted && (
                                                    <span className="bg-red-500/10 text-red-400 text-[10px] font-bold px-2 py-1 rounded uppercase tracking-wider flex items-center gap-1 border border-red-500/20">
                                                        <ShieldAlert size={12} /> Restricted
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-3xl font-black text-butterscotch mb-4">
                                                {disc.type === 'percentage' ? `${disc.value}%` : `₱${Number(disc.value).toFixed(2)}`}
                                                <span className="text-sm font-medium text-gray-500 ml-2 uppercase tracking-widest block mt-1">OFF</span>
                                            </div>
                                        </div>

                                        <div className="flex gap-2 w-full mt-4 pt-4 border-t border-white/5">
                                            <button onClick={() => handleEdit(disc)} className="flex-1 bg-white/5 hover:bg-white/10 text-white py-2 rounded-lg text-sm font-medium transition-colors border border-white/5">
                                                Edit
                                            </button>
                                            <button 
                                                onClick={() => handleOpenCopy(disc)} 
                                                className="bg-butterscotch/10 hover:bg-butterscotch/20 text-butterscotch px-3 py-2 rounded-lg text-sm font-medium transition-colors border border-butterscotch/20 flex items-center justify-center gap-1"
                                                title="Copy to another branch"
                                            >
                                                <Copy size={15} /> Copy
                                            </button>
                                            <button 
                                                onClick={() => setDeleteModal(disc)}
                                                className="flex-1 bg-red-500/10 hover:bg-red-500/20 text-red-400 py-2 rounded-lg text-sm font-medium transition-colors border border-red-500/10"
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </div>
                                ))}
                                {discounts.length === 0 && !isAdding && (
                                    <div className="col-span-full text-center py-12 border border-dashed border-white/10 rounded-2xl text-gray-500">
                                        No discounts found for this branch. Click "Add Discount" above to create one.
                                    </div>
                                )}
                            </div>
                        </div>
                    </>
                )}

                {/* Copy Discount Modal */}
                {copyModal && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center animate-fade-in">
                        <div className="bg-charcoal border border-white/10 rounded-2xl w-full max-w-md p-6 shadow-2xl animate-fade-in-up">
                            <div className="flex items-center gap-4 mb-4 text-butterscotch">
                                <div className="p-3 bg-butterscotch/20 rounded-full">
                                    <Copy size={24} />
                                </div>
                                <h3 className="text-xl font-bold text-white">Copy Discount</h3>
                            </div>
                            <p className="text-gray-400 mb-4">
                                Copy <span className="text-white font-semibold">{copyModal.discount.name}</span> to another branch. A duplicate check will prevent duplicate discounts.
                            </p>

                            <div className="mb-6">
                                <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Select Destination Branch *</label>
                                <select 
                                    value={copyModal.targetBranchId}
                                    onChange={(e) => setCopyModal({ ...copyModal, targetBranchId: e.target.value })}
                                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-butterscotch transition-colors cursor-pointer"
                                >
                                    {branches.filter(b => b.id !== managingBranchId).map(b => (
                                        <option key={b.id} value={b.id} className="text-gray-900">{b.name}</option>
                                    ))}
                                </select>
                                {branches.filter(b => b.id !== managingBranchId).length === 0 && (
                                    <p className="text-xs text-red-400 mt-2">No other branches available to copy to.</p>
                                )}
                            </div>

                            <div className="flex justify-end gap-3">
                                <button onClick={() => setCopyModal(null)} className="px-5 py-2.5 rounded-xl text-white font-medium hover:bg-white/10 transition-colors">Cancel</button>
                                <button 
                                    onClick={confirmCopy}
                                    disabled={!copyModal.targetBranchId}
                                    className="px-5 py-2.5 rounded-xl bg-butterscotch text-charcoal font-bold hover:bg-butterscotch/90 transition-colors shadow-[0_0_15px_rgba(251,189,5,0.3)] disabled:opacity-50"
                                >
                                    Copy Discount
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Delete Modal */}
                {deleteModal && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center animate-fade-in">
                        <div className="bg-charcoal border border-white/10 rounded-2xl w-full max-w-md p-6 shadow-2xl animate-fade-in-up">
                            <div className="flex items-center gap-4 mb-4 text-red-400">
                                <div className="p-3 bg-red-500/20 rounded-full">
                                    <AlertTriangle size={24} />
                                </div>
                                <h3 className="text-xl font-bold text-white">Delete Discount</h3>
                            </div>
                            <p className="text-gray-400 mb-6">
                                Are you sure you want to delete <span className="text-white font-semibold">{deleteModal.name}</span>? This action cannot be undone.
                            </p>
                            <div className="flex justify-end gap-3">
                                <button onClick={() => setDeleteModal(null)} className="px-5 py-2.5 rounded-xl text-white font-medium hover:bg-white/10 transition-colors">Cancel</button>
                                <button onClick={confirmDelete} className="px-5 py-2.5 rounded-xl bg-red-500 text-white font-bold hover:bg-red-600 transition-colors shadow-[0_0_15px_rgba(239,68,68,0.3)]">Delete Discount</button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Toast Notification */}
                {toast && (
                    <div className={`fixed bottom-8 right-8 z-50 p-4 rounded-xl shadow-2xl flex items-center gap-3 animate-fade-in-up border glass-panel ${toast.type === 'success' ? 'bg-[#1a2e1f] border-green-500/30 text-green-400' : toast.type === 'error' ? 'bg-[#2e1a1a] border-red-500/30 text-red-400' : 'bg-charcoal border-butterscotch/30 text-butterscotch'}`}>
                        {toast.type === 'success' ? <CheckCircle size={20} /> : toast.type === 'error' ? <AlertTriangle size={20} /> : <Loader2 size={20} className="animate-spin" />}
                        <span className="font-medium text-sm">{toast.message}</span>
                    </div>
                )}
            </div>
        </AdminLayout>
    );
}
