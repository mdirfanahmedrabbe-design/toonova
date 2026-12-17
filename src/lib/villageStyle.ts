// Permanent village style preset. Ported from the owner repo (src/studio.js VILLAGE_STYLE)
// and extended for Toonova stage 2: simple flat-colour 2D, thick outlines, original
// Bangladeshi village people. The characters and art are always original.
import type { VillageLocation } from './world/types';

export const VILLAGE_STYLE = {
  id: 'bangla-gram-cartoon-golpo',
  name: 'Bangla Gram Cartoon Golpo',
  nameBn: 'বাংলা গ্রাম কার্টুন গল্প',
  default: true,
  look: 'Simple flat-colour 2D cartoon, thick dark outlines, bright warm daylight. Original Bangladeshi village people. Women and girls wear a hijab with face and hands visible; no flowers on the head. Men and boys wear panjabi and topi. Children wear colourful clothes.',
  story_bn:
    'বাংলা গ্রামের পরিবার-কেন্দ্রিক গল্প: সাধারণ পরিবার, স্বামী-স্ত্রী, শাশুড়ি-বউ, বাবা-মা-সন্তান বা দাদু-নাতির সম্পর্ক। ছোট সমস্যা বা ভুল বোঝাবুঝি, আবেগ ও হাসি, শেষে নৈতিক শিক্ষা বা মন ভালো করা মোড়। দৃশ্য ধরে ধরে এগোবে, প্রতিদৃশ্যে সংলাপ থাকবে।',
  characters_bn:
    '2D কার্টুন গ্রামবাসী, নিজের বদলানো ও মৌলিক চেহারা। ফ্ল্যাট রঙ, মোটা কালো আউটলাইন। মেয়েরা হিজাব পরবে (মুখ ও হাত দেখা যাবে, মাথায় ফুল নয়), ছেলেরা পাঞ্জাবি ও টুপি পরবে। বউ শাড়ি বা সালোয়ার-কামিজ ও হিজাব, দাদু সাদা দাড়ি ও টুপি, নানি হিজাব ও চশমা, বাচ্চারা রঙিন জামা। প্রত্যেকের আলাদা রঙ ও চেহারা, সব দৃশ্যে একই।',
  backgrounds_bn:
    'বাংলা গ্রামের সহজ 2D কার্টুন ব্যাকগ্রাউন্ড: টিনের বাড়ি, মাটির বাড়ি, নলকূপ, পুকুর, ধানক্ষেত, বাজার, চায়ের দোকান, স্কুল, মসজিদ, ইটের রাস্তা, গাছ ও বাঁশঝাড়। উজ্জ্বল দিনের আলো, সবুজ প্রকৃতি, ক্যারেক্টার স্পষ্ট দেখা যাবে।',
  voice_bn:
    'উষ্ণ মিষ্টি মেয়ের বাংলা গল্প-বলার ভয়েসওভার + চরিত্র অনুযায়ী সংলাপ ভয়েস: বউ ও মায়ের মিষ্টি মেয়ের কণ্ঠ, স্বামী ও বাবার ছেলের কণ্ঠ, দাদুর বুড়ো কণ্ঠ, বাচ্চার বাচ্চা কণ্ঠ। ক্যাপশন কেবল স্পষ্টভাবে চাইলে।',
  art_en:
    'original 2D Bangladeshi village cartoon story style, flat colourful animation, thick dark outlines, simple clean shapes, warm daylight, rural family tale, original changed characters, not copied from any channel',
  character_en:
    'original 2D cartoon Bangladeshi village character, flat colours, thick dark outlines, women and girls wearing hijab with face and hands visible, no flower on head, men and boys wearing panjabi and topi, colourful modest village clothes, full body, plain solid background',
  background_en:
    'original 2D Bangladeshi village cartoon background, flat colours, thick dark outlines, tin-roof houses, mud houses, tube well, pond with ghat, green paddy fields, small bazaar, tea stall, village school, small mosque, red brick road, mango and bamboo trees, warm golden daylight, clean simple shapes, no people, no text, no watermark',
};

export const VILLAGE_RULES_EN = [
  'Use the permanent village style: flat-colour 2D, thick dark outlines, original Bangladeshi village people.',
  'Women and girls wear hijab with face and hands visible; no flowers on the head. Men and boys wear panjabi and topi.',
  'Keep every character look and location consistent with the village world store.',
  'Never copy an existing channel, character, art, voice or story. Make original work in the same spirit.',
];

export const VILLAGE_LOCATIONS: VillageLocation[] = [
  {
    id: 'tin-house',
    name: 'Tin-roof house',
    nameBn: 'টিনের চালের বাড়ি',
    kind: 'home',
    descriptionBn: 'টিনের চালের ছোট বাড়ি, মাটির উঠান, বারান্দা আর আমগাছের ছায়া।',
    promptEn: 'Bengali village tin-roof house with swept mud courtyard, veranda, mango tree, chickens',
    palette: ['#BFE8FF', '#9AD06B', '#E2574C'],
  },
  {
    id: 'mud-house',
    name: 'Mud house',
    nameBn: 'মাটির বাড়ি',
    kind: 'home',
    descriptionBn: 'কাঁচা মাটির দেয়াল, খড়ের চাল আর রঙিন দরজার মাটির বাড়ি।',
    promptEn: 'Bengali village mud house with clay walls, thatched roof, wooden door, courtyard',
    palette: ['#FFE3B8', '#C98B5A', '#7A4B32'],
  },
  {
    id: 'yard',
    name: 'Courtyard (uthon)',
    nameBn: 'উঠান',
    kind: 'home',
    descriptionBn: 'সুন্দর করে লেপা মাটির উঠান, ধানের গাদা, ঢেঁকি, তুলসী তলা আর হাঁস-মুরগি।',
    promptEn: 'Swept mud courtyard of a Bengali village home with rice heap, wooden dheki husking pedal, tulsi pot, chickens, clothesline and fence',
    palette: ['#C8ECFF', '#E7C48D', '#C96A4B'],
  },
  {
    id: 'tube-well',
    name: 'Tube well',
    nameBn: 'নলকূপ',
    kind: 'water',
    descriptionBn: 'উঠানের মাঝখানে লোহার হাতলওয়ালা নলকূপ আর পানির কলসি।',
    promptEn: 'Bengali village courtyard tube well hand pump with red-brick platform, clay water pots, green trees',
    palette: ['#CDEFFF', '#8FD0F2', '#2F80C9'],
  },
  {
    id: 'pond',
    name: 'Pond',
    nameBn: 'পুকুর ঘাট',
    kind: 'water',
    descriptionBn: 'পুকুরের সিঁড়ি, সাঁতরানো হাঁস আর ধারে কচি বাঁশঝাড়।',
    promptEn: 'Bengali village pond ghat with brick steps, ducks swimming, banana and bamboo trees',
    palette: ['#CDEFFF', '#5BB7D9', '#2E7D6B'],
  },
  {
    id: 'paddy-field',
    name: 'Paddy field',
    nameBn: 'ধানক্ষেত',
    kind: 'field',
    descriptionBn: 'সবুজ ধানের ক্ষেত, মাটির আইল আর দূরে কৃষকের হাঁটা।',
    promptEn: 'Green Bengali village paddy field with narrow mud path, distant farmers, blue sky',
    palette: ['#D9F3FF', '#7CCB58', '#E8B23A'],
  },
  {
    id: 'vegetable-garden',
    name: 'Vegetable garden',
    nameBn: 'সবজি বাগান',
    kind: 'field',
    descriptionBn: 'সারি সারি সবজির বাগান—কুমড়া, লাউয়ের মাচা, বেগুন, টমেটো আর মরিচ গাছ।',
    promptEn: 'Bengali village vegetable garden with rows of pumpkin, gourd trellis on bamboo, brinjal, tomato and chilli plants, watering pot, fence',
    palette: ['#D6F3FF', '#8FD06B', '#E8A23A'],
  },
  {
    id: 'bazaar',
    name: 'Village bazaar',
    nameBn: 'গ্রামের বাজার',
    kind: 'market',
    descriptionBn: 'সবজি, মাছ আর কাপড়ের সারি সারি দোকানওয়ালা ছোট বাজার।',
    promptEn: 'Small Bangladeshi village bazaar with vegetable stalls, fish baskets, tin sheds, people walking',
    palette: ['#FFE7C2', '#E8A85A', '#B9543E'],
  },
  {
    id: 'tea-stall',
    name: 'Tea stall',
    nameBn: 'চায়ের দোকান',
    kind: 'market',
    descriptionBn: 'টিনের চালা, কেটলি, গ্লাসের সারি আর বেঞ্চের চায়ের দোকান।',
    promptEn: 'Bengali village tea stall with tin canopy, kettle, glass rows, wooden bench, biscuit jars',
    palette: ['#FFE2B8', '#C97B4A', '#4D8B6F'],
  },
  {
    id: 'school',
    name: 'Village school',
    nameBn: 'গ্রামের স্কুল',
    kind: 'learning',
    descriptionBn: 'হলুদ রঙের টিনের স্কুল, কালো বোর্ড আর উঠানে পতাকা।',
    promptEn: 'Small Bengali village primary school, yellow tin building, blackboard veranda, flag pole, big tree',
    palette: ['#CFEFFF', '#F4D06F', '#4C8FD9'],
  },
  {
    id: 'mosque',
    name: 'Village mosque',
    nameBn: 'গ্রামের মসজিদ',
    kind: 'faith',
    descriptionBn: 'সাদা-সবুজ ছোট মসজিদ, গম্বুজ, মিনার আর পাশে ছোট পুকুর।',
    promptEn: 'Small Bangladeshi village mosque with white and green walls, dome, short minaret, pond beside it',
    palette: ['#CDEBFF', '#DDF2E4', '#4CAF88'],
  },
  {
    id: 'brick-road',
    name: 'Brick road',
    nameBn: 'ইটের রাস্তা',
    kind: 'road',
    descriptionBn: 'লাল ইটের সরু রাস্তা, দুই ধারে গাছ আর দূরে রিকশা।',
    promptEn: 'Red brick village road in Bangladesh, two sides with green trees and small houses, rickshaw far away',
    palette: ['#D5F1FF', '#C96A4B', '#7CCB58'],
  },
  {
    id: 'trees',
    name: 'Big tree',
    nameBn: 'বড় গাছ',
    kind: 'nature',
    descriptionBn: 'উঠানের ধারে বিশাল পুরোনো আমগাছ, তার ছায়ায় মাটির পথ আর বসার জায়গা।',
    promptEn: 'One huge old mango tree with wide canopy in a Bengali village, shaded mud path, hanging swing rope, bushes and flowers',
    palette: ['#D8F4FF', '#7CCB58', '#2F8F5B'],
  },
  {
    id: 'bamboo-grove',
    name: 'Bamboo grove',
    nameBn: 'বাঁশঝাড়',
    kind: 'nature',
    descriptionBn: 'ঘন সবুজ বাঁশঝাড়, সরু মাটির পথ, ঝরে পড়া বাঁশপাতা আর ছায়ায় আলোর রেখা।',
    promptEn: 'Dense green Bengali village bamboo grove with tall bamboo stalks, narrow mud path, fallen bamboo leaves, sun rays',
    palette: ['#D4F6E8', '#8FCB6B', '#3F8F5B'],
  },
  {
    id: 'river',
    name: 'River',
    nameBn: 'নদী',
    kind: 'water',
    descriptionBn: 'চওড়া নদী, ছোট নৌকা, বালুর চর, নদীর ঘাট আর ওপারের সবুজ গ্রাম।',
    promptEn: 'Wide Bangladeshi village river with small wooden country boat, sandy bank, brick ghat steps, green far bank, palm trees, birds',
    palette: ['#CDEFFF', '#6BB7E8', '#2E8F5B'],
  },
];

export const VILLAGE_STYLE_PROMPT =
  `স্থায়ী স্টাইল প্রিসেট: ${VILLAGE_STYLE.nameBn}। ${VILLAGE_STYLE.story_bn} ${VILLAGE_STYLE.characters_bn} ${VILLAGE_STYLE.backgrounds_bn} ${VILLAGE_STYLE.voice_bn} ` +
  'ব্যবহারকারী অন্য স্টাইল স্পষ্ট করে না বললে ভিডিও মানেই এই স্টাইল। ' +
  'রেফারেন্স চ্যানেলের ক্যারেক্টার, আর্ট, ভয়েস বা গল্প হুবহু কপি নয় — একই ধরনের নিজের বদলানো মৌলিক কাজ।';

export function wantsOtherStyle(q: string) {
  return /animation\s*anime|anime|3d|থ্রিডি|city|সায়েন্স|sci-fi|horror|ভূতের|news|খবর|dance|নাচ|product ad|বিজ্ঞাপন|english video|ইংরেজি ভিডিও|different style|অন্য স্টাইল/i.test(
    q || '',
  );
}

export function useVillageStyle(q: string) {
  return !wantsOtherStyle(q);
}

export function locationLabel(id: string) {
  const loc = VILLAGE_LOCATIONS.find((l) => l.id === id);
  return loc ? `${loc.nameBn} (${loc.name})` : id;
}

/** All 15 village location ids in showcase order (used for look sheets and the location check). */
export const VILLAGE_LOCATION_IDS = VILLAGE_LOCATIONS.map((l) => l.id);
