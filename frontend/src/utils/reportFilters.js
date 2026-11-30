const MANILA_TIME_ZONE = 'Asia/Manila';

export function toManilaDateInput(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: MANILA_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
}

export function appendReportParams(path, params) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value === undefined || value === null || value === '' || (key === 'branchId' && value === 'all')) return;
        query.set(key, String(value));
    });
    const suffix = query.toString();
    return suffix ? `${path}?${suffix}` : path;
}
