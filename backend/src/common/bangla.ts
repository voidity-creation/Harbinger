/** Small helpers to write Bangla alert texts. Commodity and division names come from the database (name_bn). */

const DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

/** 48.2 → ৪৮.২ */
export const bnNum = (value: number | string): string => String(value).replace(/[0-9]/g, (d) => DIGITS[Number(d)]);

/** '2027-01-27' → ২৭ জানুয়ারি ২০২৭ */
export function bnDate(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return MONTHS[m - 1] ? `${bnNum(d)} ${MONTHS[m - 1]} ${bnNum(y)}` : isoDate;
}

/** A country that is missing here is shown with its English name. Add new ones freely. */
const COUNTRIES: Record<string, string> = {
  India: 'ভারত', Indonesia: 'ইন্দোনেশিয়া', Malaysia: 'মালয়েশিয়া', Brazil: 'ব্রাজিল', Argentina: 'আর্জেন্টিনা',
  Thailand: 'থাইল্যান্ড', China: 'চীন', Pakistan: 'পাকিস্তান', Myanmar: 'মিয়ানমার', Egypt: 'মিশর', Turkey: 'তুরস্ক',
  Ukraine: 'ইউক্রেন', Russia: 'রাশিয়া', Vietnam: 'ভিয়েতনাম', Bangladesh: 'বাংলাদেশ', Australia: 'অস্ট্রেলিয়া',
  Canada: 'কানাডা', 'United States': 'যুক্তরাষ্ট্র', 'New Zealand': 'নিউজিল্যান্ড', Netherlands: 'নেদারল্যান্ডস',
};
export const bnCountry = (name: string): string => COUNTRIES[name] ?? name;
