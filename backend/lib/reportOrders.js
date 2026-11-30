const finalizedStatusPredicate = (alias = 'o') => `${alias}.status IN ('paid', 'refunded')`;

const finalizedOrdersWhere = (alias = 'o') => `WHERE ${finalizedStatusPredicate(alias)}`;

const finalizedOrdersAnd = (alias = 'o') => `AND ${finalizedStatusPredicate(alias)}`;

module.exports = { finalizedStatusPredicate, finalizedOrdersWhere, finalizedOrdersAnd };
