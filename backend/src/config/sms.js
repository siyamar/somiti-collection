// Alpha SMS (sms.net.bd) কনফিগারেশন
//
// API Key এখানে লিখে দিলে Hostinger-এ আলাদা করে কিছু সেট করতে হবে না।
// সতর্কতা: এই ফাইল GitHub-এ যায়। রিপো public হলে যে কেউ key দেখে আপনার ব্যালেন্স খরচ করতে পারবে।
//
// কোন key ব্যবহার হবে (আগেরটা থাকলে সেটাই):
//   1. সেটিংস পাতায় দেওয়া API Key (ডাটাবেস)
//   2. .env-এর SMS_API_KEY
//   3. নিচের ALPHA_SMS_API_KEY
export const ALPHA_SMS_API_KEY = '';

// অনুমোদিত মাস্কিং Sender ID থাকলে এখানে দিন, না থাকলে খালি রাখুন
export const ALPHA_SMS_SENDER_ID = '';

export const ALPHA_SMS_BASE_URL = 'https://api.sms.net.bd';
