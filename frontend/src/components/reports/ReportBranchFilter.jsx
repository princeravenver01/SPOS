import React, { useEffect, useState } from 'react';
import { Store } from 'lucide-react';

export default function ReportBranchFilter({ value, onChange }) {
    const [branches, setBranches] = useState([]);

    useEffect(() => {
        let active = true;
        fetch('/api/branches')
            .then(response => response.ok ? response.json() : [])
            .then(data => {
                if (active) setBranches(Array.isArray(data) ? data : []);
            })
            .catch(error => console.error('Failed to load report branches', error));
        return () => { active = false; };
    }, []);

    return (
        <label className="flex items-center gap-2 rounded-lg border border-charcoal-light bg-charcoal px-3 py-2 text-sm text-gray-300">
            <Store size={15} className="text-butterscotch" />
            <span className="sr-only">Branch</span>
            <select
                aria-label="Branch"
                value={value}
                onChange={event => onChange(event.target.value)}
                className="bg-transparent text-sm text-white outline-none"
            >
                <option value="all">All Branches</option>
                {branches.map(branch => (
                    <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
            </select>
        </label>
    );
}
