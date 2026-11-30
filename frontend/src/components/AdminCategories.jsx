import React, { useState, useEffect } from 'react';
import { FileText, Plus, Edit2, Trash2, CheckCircle, Loader2, AlertTriangle, Store, ArrowLeft } from 'lucide-react';
import AdminLayout from './AdminLayout';

export default function AdminCategories() {
    const [categories, setCategories] = useState([]);
    const [branches, setBranches] = useState([]);
    const [managingBranchId, setManagingBranchId] = useState(null);

    const [isAdding, setIsAdding] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [newCategory, setNewCategory] = useState({ name: '', color: '#fbbd05' });

    // Toast and Modal State
    const [toast, setToast] = useState(null);
    const [deleteModal, setDeleteModal] = useState(null);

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
            fetchCategories();
        } else {
            setCategories([]);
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

    const fetchCategories = async () => {
        if (!managingBranchId) return;
        try {
            const res = await fetch(`/api/categories?branch_id=${managingBranchId}`);
            const data = await res.json();
            setCategories(data);
        } catch (err) {
            console.error('Failed to fetch categories', err);
        }
    };

    const handleSave = async (e) => {
        e.preventDefault();
        try {
            showToast('loading', 'Saving category...');
            if (editingId) {
                await fetch(`/api/categories/${editingId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(newCategory)
                });
            } else {
                await fetch('/api/categories', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...newCategory, branch_id: managingBranchId })
                });
            }
            fetchCategories();
            setIsAdding(false);
            setEditingId(null);
            setNewCategory({ name: '', color: '#fbbd05' });
            showToast('success', 'Category saved successfully!');
        } catch (err) {
            console.error(err);
            showToast('error', 'Failed to save category');
        }
    };

    const confirmDelete = async () => {
        try {
            showToast('loading', 'Deleting category...');
            await fetch(`/api/categories/${deleteModal.id}`, { method: 'DELETE' });
            fetchCategories();
            setDeleteModal(null);
            showToast('success', 'Category deleted successfully!');
        } catch (err) {
            console.error(err);
            showToast('error', 'Failed to delete category.');
        }
    };

    const handleEdit = (cat) => {
        setEditingId(cat.id);
        setNewCategory({ name: cat.name, color: cat.color });
        setIsAdding(true);
    };

    const handleCancel = () => {
        setIsAdding(false);
        setEditingId(null);
        setNewCategory({ name: '', color: '#fbbd05' });
    };

    const colors = ['#fbbd05', '#ef4444', '#3b82f6', '#10b981', '#8b5cf6', '#ec4899', '#f97316'];

    return (
        <AdminLayout>
            <div className="flex flex-col h-full">
                {!managingBranchId ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 max-w-4xl mx-auto w-full animate-fade-in-up">
                        <div className="w-16 h-16 rounded-full bg-butterscotch/20 flex items-center justify-center mb-6">
                            <Store size={32} className="text-butterscotch" />
                        </div>
                        <h2 className="text-3xl font-bold text-white mb-3">Select Branch to Manage Categories</h2>
                        <p className="text-gray-400 mb-8 text-center max-w-lg">Choose a branch to view, add, or edit its specific product categories.</p>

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
                                    Categories <span className="text-sm font-normal text-gray-400 bg-black/30 px-3 py-1 rounded-full border border-white/5">{branches.find(b => b.id === managingBranchId)?.name}</span>
                                </h2>
                                <p className="text-sm text-gray-400">Organize your products into display categories for this branch.</p>
                            </div>
                            {!isAdding && (
                                <button 
                                    onClick={() => setIsAdding(true)}
                                    className="bg-butterscotch hover:bg-butterscotch/90 text-charcoal font-bold px-6 py-3 rounded-xl transition-colors shadow-[0_0_15px_rgba(251,189,5,0.2)] flex items-center gap-2"
                                >
                                    <Plus size={20} /> Add Category
                                </button>
                            )}
                        </div>

                        <div className="flex-1 overflow-y-auto">
                            {isAdding && (
                                <div className="mb-8 p-8 glass-card rounded-2xl border border-charcoal-light animate-fade-in-up">
                                    <h3 className="text-xl font-bold text-white mb-6 pb-4 border-b border-white/10 flex items-center gap-2">
                                        <FileText size={20} className="text-butterscotch" /> {editingId ? 'Edit Category' : 'New Category'}
                                    </h3>
                                    
                                    <form onSubmit={handleSave}>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Category Name *</label>
                                                <input required type="text" value={newCategory.name} onChange={e => setNewCategory({...newCategory, name: e.target.value})} className="w-full bg-black/20 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-butterscotch transition-colors" placeholder="e.g. Desserts" />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wider">Label Color</label>
                                                <div className="flex items-center gap-3 mt-2">
                                                    {colors.map(color => (
                                                        <button
                                                            key={color}
                                                            type="button"
                                                            onClick={() => setNewCategory({...newCategory, color})}
                                                            className={`w-10 h-10 rounded-full transition-transform ${newCategory.color === color ? 'ring-2 ring-white scale-110 shadow-lg' : 'opacity-70 hover:opacity-100'}`}
                                                            style={{ backgroundColor: color }}
                                                        />
                                                    ))}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
                                            <button type="button" onClick={handleCancel} className="bg-white/5 hover:bg-white/10 text-white font-bold px-6 py-3 rounded-xl transition-colors border border-white/10">
                                                Cancel
                                            </button>
                                            <button type="submit" className="bg-butterscotch hover:bg-butterscotch/90 text-charcoal font-bold px-8 py-3 rounded-xl transition-colors shadow-[0_0_15px_rgba(251,189,5,0.2)]">
                                                {editingId ? 'Update' : 'Save Category'}
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                                {categories.map(cat => (
                                    <div key={cat.id} className="glass-card p-6 rounded-2xl flex flex-col items-center text-center group border border-white/5 hover:border-white/10 transition-colors">
                                        <div 
                                            className="w-16 h-16 rounded-2xl mb-4 flex items-center justify-center shadow-lg"
                                            style={{ backgroundColor: `${cat.color}20`, border: `1px solid ${cat.color}` }}
                                        >
                                            <FileText size={28} style={{ color: cat.color }} />
                                        </div>
                                        <h4 className="text-lg font-bold text-white mb-4">{cat.name}</h4>
                                        
                                        <div className="flex gap-2 w-full mt-auto">
                                            <button 
                                                onClick={() => handleEdit(cat)}
                                                className="flex-1 bg-white/5 hover:bg-white/10 text-white py-2 rounded-lg text-sm font-medium transition-colors border border-white/5"
                                            >
                                                Edit
                                            </button>
                                            <button 
                                                onClick={() => setDeleteModal(cat)}
                                                className="flex-1 bg-red-500/10 hover:bg-red-500/20 text-red-400 py-2 rounded-lg text-sm font-medium transition-colors border border-red-500/10"
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </div>
                                ))}
                                {categories.length === 0 && !isAdding && (
                                    <div className="col-span-full text-center py-12 border border-dashed border-white/10 rounded-2xl text-gray-500">
                                        No categories found for this branch. Click "Add Category" above to create one.
                                    </div>
                                )}
                            </div>
                        </div>
                    </>
                )}

                {/* Delete Modal */}
                {deleteModal && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center animate-fade-in">
                        <div className="bg-charcoal border border-white/10 rounded-2xl w-full max-w-md p-6 shadow-2xl animate-fade-in-up">
                            <div className="flex items-center gap-4 mb-4 text-red-400">
                                <div className="p-3 bg-red-500/20 rounded-full">
                                    <AlertTriangle size={24} />
                                </div>
                                <h3 className="text-xl font-bold text-white">Delete Category</h3>
                            </div>
                            <p className="text-gray-400 mb-6">
                                Are you sure you want to delete the <span className="text-white font-semibold">{deleteModal.name}</span> category? This action cannot be undone.
                            </p>
                            <div className="flex justify-end gap-3">
                                <button onClick={() => setDeleteModal(null)} className="px-5 py-2.5 rounded-xl text-white font-medium hover:bg-white/10 transition-colors">Cancel</button>
                                <button onClick={confirmDelete} className="px-5 py-2.5 rounded-xl bg-red-500 text-white font-bold hover:bg-red-600 transition-colors shadow-[0_0_15px_rgba(239,68,68,0.3)]">Delete Category</button>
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
