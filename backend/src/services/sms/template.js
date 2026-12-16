// দৈনিক জমার SMS টেমপ্লেট।
// বাংলা SMS-এ 1 পার্ট = 70 অক্ষর (এর বেশি হলে 2-3টি SMS-এর দাম কাটে)। তাই নাম বাদ দিয়ে
// ছোট রাখা হয়েছে — সাধারণ হিসাবে 66 অক্ষর, 6 অঙ্কের ঋণ বাকি থাকলেও 70-এর মধ্যে।
export const DEFAULT_SMS_TEMPLATE = [
  'সবুজ বাংলা সমিতি',
  '{date}',
  'কিস্তি {kisti} বাকি {loan_due}',
  'সঞ্চয় {savings} মোট {total_savings}',
].join('\n');

// আগের ডিফল্ট টেমপ্লেটগুলো; ডাটাবেসে এগুলোর কোনোটা থাকলে সার্ভার চালুর সময় নতুনটায় বদলায়।
// কেউ নিজে টেমপ্লেট বদলে থাকলে সেটা ছোঁয়া হয় না।
export const OLD_DEFAULT_SMS_TEMPLATES = [
  '{name}, আজ {date} ৳{amount} জমা হয়েছে। আপনার মোট জমা ৳{total}। -{org}',
  '{name}, আজ\nকিস্তি {kisti}\nসঞ্চয় {savings}\nকিস্তি বাকি {loan_due}\nমোট সঞ্চয় {total_savings}\nসময়মতো জমা দেওয়ার জন্য ধন্যবাদ\n-সবুজ বাংলা সমিতি',
];

export const SMS_SINGLE_PART_LIMIT = 70;

/**
 * টেমপ্লেটের {variable} বদলে আসল মান বসায়। একই ভেরিয়েবল একাধিকবার থাকলেও সবগুলো বদলায়।
 *
 * ভেরিয়েবল: name, member_code, date, kisti, savings, loan_due, total_savings,
 *            amount (আজকের মোট জমা), total (সব মিলিয়ে মোট জমা), org
 */
export function renderSmsTemplate(template, values) {
  return String(template || DEFAULT_SMS_TEMPLATE).replace(/\{(\w+)\}/g, (match, key) =>
    values[key] !== undefined && values[key] !== null ? String(values[key]) : match
  );
}

/**
 * দৈনিক জমার SMS। তারিখ 16-12-26 আকারে বসে; লেখা 70 অক্ষর ছাড়িয়ে গেলে বছর বাদ দিয়ে (16-12)
 * আবার বানায়, যাতে বড় অঙ্কেও 1টি SMS-এ যায়।
 *
 * @param {string} template
 * @param {Object} values - renderSmsTemplate-এর মান, সাথে collectDate (dayjs অবজেক্ট)
 */
export function renderDailySms(template, { collectDate, ...values }) {
  const full = renderSmsTemplate(template, { ...values, date: collectDate.format('DD-MM-YY') });
  if (full.length <= SMS_SINGLE_PART_LIMIT) return full;
  return renderSmsTemplate(template, { ...values, date: collectDate.format('DD-MM') });
}
