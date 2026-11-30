const sameId = (left, right) => String(left) === String(right);
const cleanNumber = value => Number(Number(value || 0).toFixed(10));

function taxApplies(order, tax, taxBranches, taxDining) {
    const branchIds = taxBranches.filter(row => sameId(row.tax_id, tax.id)).map(row => row.branch_id);
    if (branchIds.length > 0 && !branchIds.some(id => sameId(id, order.branch_id))) return false;

    const diningIds = taxDining.filter(row => sameId(row.tax_id, tax.id)).map(row => row.dining_option_id);
    if (tax.depends_on_dining && diningIds.length > 0 && !diningIds.some(id => sameId(id, order.dining_option_id))) return false;
    return true;
}

function calculateTaxReport({ orders = [], taxes = [], taxBranches = [], taxDining = [] }) {
    const totals = new Map(taxes.map(tax => [String(tax.id), {
        tax_name: tax.name,
        tax_rate: Number(tax.rate) || 0,
        taxable_sales: 0,
        tax_amount: 0,
        applied: false
    }]));
    const taxableOrderIds = new Set();

    for (const order of orders) {
        const applicable = taxes.filter(tax => taxApplies(order, tax, taxBranches, taxDining));
        if (applicable.length === 0) continue;
        taxableOrderIds.add(order.id);

        const net = Math.max(0, Number(order.net_amount) || 0);
        const addedFixed = applicable
            .filter(tax => tax.calculation_type === 'added' && tax.rate_type !== '%')
            .reduce((sum, tax) => sum + Math.max(0, Number(tax.rate) || 0), 0);
        const addedPercentRate = applicable
            .filter(tax => tax.calculation_type === 'added' && tax.rate_type === '%')
            .reduce((sum, tax) => sum + Math.max(0, Number(tax.rate) || 0), 0);
        const discountedSubtotal = Math.max(0, net - addedFixed) / (1 + addedPercentRate / 100);

        for (const tax of applicable) {
            const total = totals.get(String(tax.id));
            const rate = Math.max(0, Number(tax.rate) || 0);
            let taxableSales = discountedSubtotal;
            let taxAmount;

            if (tax.rate_type === '%' && tax.calculation_type === 'included') {
                taxableSales = discountedSubtotal / (1 + rate / 100);
                taxAmount = discountedSubtotal - taxableSales;
            } else if (tax.rate_type === '%') {
                taxAmount = discountedSubtotal * rate / 100;
            } else if (tax.calculation_type === 'included') {
                taxAmount = Math.min(discountedSubtotal, rate);
                taxableSales = discountedSubtotal - taxAmount;
            } else {
                taxAmount = Math.min(net, rate);
            }

            total.taxable_sales += taxableSales;
            total.tax_amount += taxAmount;
            total.applied = true;
        }
    }

    return {
        tableData: [...totals.values()]
            .filter(total => total.applied)
            .map(({ applied: _applied, ...total }) => ({
                ...total,
                taxable_sales: cleanNumber(total.taxable_sales),
                tax_amount: cleanNumber(total.tax_amount)
            })),
        taxableOrderIds
    };
}

module.exports = { calculateTaxReport };
