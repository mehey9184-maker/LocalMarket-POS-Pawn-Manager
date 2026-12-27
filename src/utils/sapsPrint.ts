import type { SapsEntry } from '../types';
import type { PrintableDocument } from '../types/printing';

/** A copy of the existing register record, not a new legal certification. */
export function buildSapsEntryPrint(entry: SapsEntry, shopName: string): PrintableDocument {
  const field = (label:string, value: unknown) => ({label,value: String(value ?? '').trim() || 'Not recorded'});
  const details = [
    field('Record status',entry.isCancelled ? 'CANCELLED – retained for audit' : entry.verificationStatus),
    field('Person',entry.customerName), field('Identity reference',entry.customerIdNumber),
    field('Address',entry.customerAddress), field('Contact',entry.customerPhone),
    field('Item',entry.itemDescription), field('Category',entry.category),
    field('Serial / IMEI',entry.serialOrImei), field('Condition',entry.condition),
    field('Acquisition type',entry.acquisitionType), field('Officer',entry.officerName),
    field('Station reference',entry.policeStationRef),
  ];
  if(entry.isCancelled) details.push(field('Cancellation date',entry.cancelledAt),field('Cancellation reason',entry.cancelReason));
  return {type:'register',refId:entry.entryNumber,shopName,timestamp:entry.timestamp,details,items:[{description:'Original consideration recorded',amount:entry.considerationPaid}],total:entry.considerationPaid};
}
