import type { AlertAction, NewsEventType } from '../../api/types';
import type { Txt } from '../../i18n';

/** Labels shared by the radar, simulator and alert panels. */
export const EVENT_TEXT: Record<NewsEventType, Txt> = {
  export_ban: { en: 'Export ban', bn: 'রপ্তানি নিষেধাজ্ঞা' },
  export_restriction: { en: 'Export restriction', bn: 'রপ্তানি সীমিতকরণ' },
  duty_hike: { en: 'Duty increase', bn: 'শুল্ক বৃদ্ধি' },
  none: { en: 'No measure', bn: 'কোনো ব্যবস্থা নয়' },
};
export const EVENT_TONE: Record<NewsEventType, 'r' | 'a' | 'g'> = { export_ban: 'r', export_restriction: 'a', duty_hike: 'a', none: 'g' };

export const ACTION_TEXT: Record<AlertAction, Txt> = {
  send_dncrp: { en: 'Send to DNCRP', bn: 'ভোক্তা অধিদপ্তরে পাঠান' },
  approve_release: { en: 'Approve release plan', bn: 'সরবরাহ পরিকল্পনা অনুমোদন' },
  notify_ministry: { en: 'Notify ministry', bn: 'মন্ত্রণালয়কে জানান' },
  dismiss: { en: 'Dismiss', bn: 'বাতিল করুন' },
};
export const DONE_TEXT: Record<AlertAction, Txt> = {
  send_dncrp: { en: 'Sent to DNCRP', bn: 'ভোক্তা অধিদপ্তরে পাঠানো হয়েছে' },
  approve_release: { en: 'Release approved', bn: 'সরবরাহ অনুমোদিত' },
  notify_ministry: { en: 'Ministry notified', bn: 'মন্ত্রণালয়কে জানানো হয়েছে' },
  dismiss: { en: 'Dismissed', bn: 'বাতিল' },
};

const COUNTRY_BN: Record<string, string> = {
  India: 'ভারত', Indonesia: 'ইন্দোনেশিয়া', Malaysia: 'মালয়েশিয়া', Brazil: 'ব্রাজিল', Argentina: 'আর্জেন্টিনা',
  Thailand: 'থাইল্যান্ড', China: 'চীন', Pakistan: 'পাকিস্তান', Myanmar: 'মিয়ানমার', Egypt: 'মিশর', Turkey: 'তুরস্ক',
  Ukraine: 'ইউক্রেন', Russia: 'রাশিয়া', Vietnam: 'ভিয়েতনাম', Bangladesh: 'বাংলাদেশ',
};
export const countryText = (name: string): Txt => ({ en: name, bn: COUNTRY_BN[name] ?? name });
