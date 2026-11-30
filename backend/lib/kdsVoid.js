function validateKdsStatus(status) {
  const normalized = String(status || '').trim().toLowerCase();
  if (normalized !== 'pending' && normalized !== 'served') {
    throw new Error('Invalid KDS status. Expected pending or served.');
  }
  return normalized;
}

function validateVoidAuditInput({ reason, authorizedByUserId = null, authorizedByName = null } = {}) {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new Error('Void reason is required.');
  }
  return {
    reason: cleanReason,
    authorizedByUserId: authorizedByUserId || null,
    authorizedByName: authorizedByName ? String(authorizedByName).trim() : null,
  };
}

module.exports = {
  validateKdsStatus,
  validateVoidAuditInput,
};
