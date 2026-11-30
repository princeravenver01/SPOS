export function normalizeTax(tax) {
    return {
        ...tax,
        rateType: tax.rateType ?? tax.rate_type,
        calculationType: tax.calculationType ?? tax.calculation_type,
        dependsOnDining: Boolean(tax.dependsOnDining ?? tax.depends_on_dining)
    };
}
