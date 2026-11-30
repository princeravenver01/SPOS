function addBranchPredicate(whereClause, params, branchId, alias = 'o') {
    if (!branchId || branchId === 'all') {
        return { whereClause, params: [...params] };
    }
    return {
        whereClause: `${whereClause} AND ${alias}.branch_id = ?`,
        params: [...params, branchId]
    };
}

function manilaDateSql(column) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(column)) {
        throw new Error('Invalid SQL date column');
    }
    return `DATE(CONVERT_TZ(${column}, '+00:00', '+08:00'))`;
}

module.exports = { addBranchPredicate, manilaDateSql };
