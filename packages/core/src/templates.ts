import type { ColumnDef, SectionTemplate } from './types';

/** Columns every expense section starts with (see docs/03-default-sections.md). */
export const EXPENSE_SYSTEM_COLUMNS: ColumnDef[] = [
  { key: 'title', label: 'Item / Vendor', type: 'text', isSystem: true, required: true },
  { key: 'function_id', label: 'Function', type: 'function', isSystem: true },
  { key: 'side', label: 'Side', type: 'side', isSystem: true },
  { key: 'estimated', label: 'Estimated', type: 'currency', isSystem: true },
  { key: 'final_amount', label: 'Final amount', type: 'currency', isSystem: true },
  { key: 'paid', label: 'Paid', type: 'currency', isSystem: true },
  { key: 'balance', label: 'Balance', type: 'currency', isSystem: true },
  { key: 'due_date', label: 'Due date', type: 'date', isSystem: true },
  {
    key: 'status',
    label: 'Status',
    type: 'select',
    isSystem: true,
    options: ['planned', 'booked', 'partly_paid', 'paid', 'cancelled'],
  },
  { key: 'assignee_ids', label: 'Assigned to', type: 'person', isSystem: true },
  { key: 'notes', label: 'Notes', type: 'long_text', isSystem: true },
];

export const TASK_SYSTEM_COLUMNS: ColumnDef[] = [
  { key: 'title', label: 'Task', type: 'text', isSystem: true, required: true },
  { key: 'function_id', label: 'Function', type: 'function', isSystem: true },
  { key: 'side', label: 'Side', type: 'side', isSystem: true },
  { key: 'due_date', label: 'Due', type: 'date', isSystem: true },
  { key: 'status', label: 'Status', type: 'select', isSystem: true, options: ['todo', 'doing', 'done'] },
  { key: 'assignee_ids', label: 'Assignees', type: 'person', isSystem: true },
  { key: 'notes', label: 'Notes', type: 'long_text', isSystem: true },
];

export const LIST_SYSTEM_COLUMNS: ColumnDef[] = [
  { key: 'title', label: 'Name', type: 'text', isSystem: true, required: true },
  { key: 'side', label: 'Side', type: 'side', isSystem: true },
  { key: 'notes', label: 'Notes', type: 'long_text', isSystem: true },
];

const c = (key: string, label: string, type: ColumnDef['type'] = 'text', options?: string[]): ColumnDef => ({
  key,
  label,
  type,
  ...(options ? { options } : {}),
});

/** Section colours map to the 8 muted tints in @shaadi/ui-tokens. */
export const DEFAULT_SECTIONS: SectionTemplate[] = [
  { key: 'venue', name: 'Venue', type: 'expense', icon: 'bank', color: 'peacock', columns: [c('address', 'Address'), c('capacity', 'Capacity', 'number'), c('contract', 'Contract', 'file')] },
  { key: 'catering', name: 'Catering', type: 'expense', icon: 'cooking-pot', color: 'marigold', columns: [c('menu', 'Menu', 'long_text'), c('plates', 'Plates', 'number'), c('per_plate', 'Per-plate rate', 'currency'), c('food_type', 'Food type', 'select', ['Veg', 'Non-veg', 'Jain', 'Mixed'])] },
  { key: 'decor', name: 'Decor & Flowers', type: 'expense', icon: 'flower', color: 'haldi', columns: [c('theme', 'Theme'), c('mandap', 'Mandap', 'checkbox')] },
  { key: 'photo', name: 'Photography & Video', type: 'expense', icon: 'camera', color: 'peacock', columns: [c('package', 'Package'), c('delivery', 'Delivery date', 'date')] },
  { key: 'bridal_wear', name: 'Bridal Wear', type: 'expense', icon: 'dress', color: 'rani', defaultSide: 'bride', columns: [c('shop', 'Designer / Shop'), c('fitting', 'Fitting date', 'date')] },
  { key: 'groom_wear', name: 'Groom Wear', type: 'expense', icon: 't-shirt', color: 'peacock', defaultSide: 'groom', columns: [c('shop', 'Shop'), c('fitting', 'Fitting date', 'date')] },
  { key: 'jewellery', name: 'Jewellery', type: 'expense', icon: 'diamond', color: 'marigold', isPrivate: true, columns: [c('weight_g', 'Weight (g)', 'number'), c('purity', 'Purity', 'select', ['24K', '22K', '18K', 'Silver', 'Diamond']), c('making', 'Making charges', 'currency'), c('shop', 'Shop')] },
  { key: 'makeup', name: 'Makeup & Mehendi', type: 'expense', icon: 'paint-brush', color: 'rani', columns: [c('artist', 'Artist'), c('for_whom', 'For whom'), c('trial', 'Trial date', 'date')] },
  { key: 'music', name: 'Music & Entertainment', type: 'expense', icon: 'music-notes', color: 'mehendi', columns: [c('kind', 'Kind', 'select', ['DJ', 'Band', 'Dhol', 'Ghodi', 'Choreographer', 'Other']), c('hours', 'Hours', 'number')] },
  { key: 'pandit', name: 'Pandit & Puja Samagri', type: 'expense', icon: 'fire', color: 'sindoor', columns: [c('samagri', 'Samagri list', 'long_text')] },
  { key: 'invitations', name: 'Invitations', type: 'expense', icon: 'envelope', color: 'rani', columns: [c('quantity', 'Quantity', 'number'), c('printer', 'Printer')] },
  { key: 'gifts', name: 'Gifts & Favours', type: 'expense', icon: 'gift', color: 'sindoor', isPrivate: true, columns: [c('for_relation', 'For (relation)'), c('quantity', 'Quantity', 'number')] },
  { key: 'travel', name: 'Travel & Transport', type: 'expense', icon: 'bus', color: 'chandan', columns: [c('vehicle', 'Vehicle'), c('count', 'Count', 'number'), c('route', 'From → To'), c('driver_phone', 'Driver phone', 'phone')] },
  { key: 'stay', name: 'Accommodation', type: 'expense', icon: 'bed', color: 'chandan', columns: [c('hotel', 'Hotel'), c('rooms', 'Rooms', 'number'), c('check_in', 'Check-in', 'date')] },
  { key: 'shagun', name: 'Shagun Register', type: 'custom', icon: 'money', color: 'mehendi', isPrivate: true, columns: [c('relation', 'Relation'), c('amount', 'Amount', 'currency'), c('mode', 'Mode', 'select', ['Cash', 'UPI', 'Cheque', 'Gift']), c('returned', 'Return gift done', 'checkbox')] },
  { key: 'misc', name: 'Miscellaneous', type: 'expense', icon: 'receipt', color: 'chandan', columns: [] },
  { key: 'tasks', name: 'Tasks', type: 'task', icon: 'check-square', color: 'mehendi', columns: [c('priority', 'Priority', 'select', ['Low', 'Medium', 'High'])] },
  { key: 'guests', name: 'Guest List', type: 'guest', icon: 'users-three', color: 'haldi', columns: [c('count', 'Members', 'number'), c('phone', 'Phone', 'phone'), c('city', 'City'), c('dietary', 'Dietary', 'select', ['Veg', 'Non-veg', 'Jain'])] },
  { key: 'vendors', name: 'Vendors', type: 'vendor', icon: 'address-book', color: 'peacock', columns: [c('category', 'Category'), c('phone', 'Phone', 'phone'), c('whatsapp', 'WhatsApp', 'phone'), c('rating', 'Rating', 'select', ['1', '2', '3', '4', '5'])] },
];

export function systemColumnsFor(type: SectionTemplate['type']): ColumnDef[] {
  if (type === 'expense') return EXPENSE_SYSTEM_COLUMNS;
  if (type === 'task') return TASK_SYSTEM_COLUMNS;
  return LIST_SYSTEM_COLUMNS;
}

export const FUNCTION_TEMPLATES = {
  north_indian: ['Roka', 'Sagai', 'Tilak', 'Haldi', 'Mehendi', 'Sangeet', 'Ghodi Chadhna', 'Baraat', 'Jaimala', 'Pheras', 'Vidaai', 'Griha Pravesh', 'Reception'],
  punjabi: ['Roka', 'Chunni', 'Sagai', 'Chooda', 'Maiyan', 'Jaggo', 'Mehendi', 'Sangeet', 'Baraat', 'Milni', 'Anand Karaj', 'Doli', 'Reception'],
  gujarati: ['Sagai', 'Ganesh Sthapana', 'Mandap Mahurat', 'Pithi', 'Mehendi', 'Garba', 'Jaan', 'Hasta Melap', 'Pheras', 'Vidaai', 'Reception'],
  marathi: ['Sakharpuda', 'Kelvan', 'Haldi', 'Seemant Pujan', 'Antarpat', 'Mangalashtak', 'Saptapadi', 'Varat', 'Reception'],
  bengali: ['Aashirbaad', 'Aiburobhaat', 'Gaye Holud', 'Bor Jatri', 'Shubho Drishti', 'Mala Badal', 'Sampradan', 'Saat Paak', 'Bashor Ghar', 'Bou Bhaat'],
  tamil: ['Nichayathartham', 'Panda Kaal Muhurtham', 'Nalangu', 'Kashi Yatra', 'Oonjal', 'Kanyadaanam', 'Muhurtham', 'Saptapadi', 'Reception'],
  telugu: ['Pellikuthuru', 'Snathakam', 'Kashi Yatra', 'Mangala Snanam', 'Jeelakarra Bellam', 'Talambralu', 'Saptapadi', 'Appagintalu'],
  muslim: ['Mangni', 'Manjha', 'Mehendi', 'Nikah', 'Rukhsati', 'Walima'],
  sikh: ['Roka', 'Kurmai', 'Chunni', 'Maiyan', 'Jaggo', 'Anand Karaj', 'Doli', 'Reception'],
  christian: ['Engagement', 'Bridal Shower', 'Bachelor Party', 'Church Wedding', 'Reception'],
  court: ['Registration', 'Family Dinner', 'Reception'],
  blank: [],
} as const satisfies Record<string, readonly string[]>;

export type WeddingTemplate = keyof typeof FUNCTION_TEMPLATES;

export const TEMPLATE_LABELS: Record<WeddingTemplate, string> = {
  north_indian: 'North Indian',
  punjabi: 'Punjabi',
  gujarati: 'Gujarati',
  marathi: 'Marathi',
  bengali: 'Bengali',
  tamil: 'Tamil',
  telugu: 'Telugu',
  muslim: 'Muslim',
  sikh: 'Sikh',
  christian: 'Christian',
  court: 'Court / Small',
  blank: 'Start blank',
};

/** Seeded as tasks under the matching function. */
export const RITUAL_CHECKLISTS: Record<string, string[]> = {
  Haldi: ['Haldi + chandan paste', 'Yellow outfits / dupattas', 'Marigold decor', 'Old clothes for bride & groom', 'Towels & water'],
  Mehendi: ['Mehendi artist booked', 'Mehendi cones', 'Seating & cushions', 'Music playlist', 'Lemon-sugar mix'],
  Sangeet: ['Choreographer', 'Performance order', 'Sound check', 'Stage & lights', 'Emcee'],
  Baraat: ['Ghodi / car', 'Band / dhol', 'Safa for baraatis', 'Route & police permission', 'Milni gifts', 'Sehra'],
  Pheras: ['Pandit ji confirmed', 'Havan samagri', 'Mandap ready', 'Mangalsutra', 'Sindoor', 'Gathbandhan cloth'],
  Vidaai: ['Car decorated', 'Rice / coins for ritual', "Bride's bags packed"],
  Reception: ['Stage', 'Guest gifts', 'Photo booth', 'Shagun box & register'],
};
