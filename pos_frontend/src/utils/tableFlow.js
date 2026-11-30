export function resolveOccupiedTableAction({ cartLength, existingTickets = [], choice }) {
  if (cartLength > 0 && existingTickets.length > 0) {
    if (choice === 'add_to_existing') {
      return { action: 'merge_into_existing', ticketId: existingTickets[0].id };
    }
    return { action: 'cancel' };
  }
  return { action: 'open_new' };
}

export function canExecuteMoveOrMerge({ confirmed }) {
  return Boolean(confirmed);
}
