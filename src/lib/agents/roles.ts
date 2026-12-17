// 100 agent roles across 10 categories. The coordinator selects the most relevant
// roles for each task, runs their subtasks in parallel with limited concurrency,
// then merges the outputs into one result.

export interface AgentRole {
  id: string;
  name: string;
  nameBn: string;
  category: string;
  categoryName: string;
  categoryNameBn: string;
  brief: string;
  keywords: string[];
}

interface RoleSeed {
  name: string;
  nameBn: string;
  brief: string;
  keywords: string[];
}

interface CategorySeed {
  key: string;
  name: string;
  nameBn: string;
  roles: RoleSeed[];
}

const CATEGORY_SEEDS: CategorySeed[] = [
  {
    key: 'story',
    name: 'Story & Concept',
    nameBn: 'গল্প ও ভাবনা',
    roles: [
      { name: 'Story Architect', nameBn: 'গল্প স্থপতি', brief: 'Shape the beginning, middle and satisfying ending of the village story.', keywords: ['story', 'গল্প', 'beginning', 'ending', 'plot', 'কাহিনি', 'শুরু', 'শেষ'] },
      { name: 'Theme Miner', nameBn: 'ভাবনার খনিকর্মী', brief: 'Find the simple human theme behind the request.', keywords: ['theme', 'মূলভাব', 'শিক্ষা', 'meaning', 'moral', 'নৈতিক'] },
      { name: 'Folk Tale Researcher', nameBn: 'লোককথা গবেষক', brief: 'Draw on original village folklore patterns without copying any source.', keywords: ['folk', 'লোককথা', 'রূপকথা', 'tradition', 'ঐতিহ্য', 'village'] },
      { name: 'Moral Weaver', nameBn: 'নৈতিক শিক্ষার বुनকার', brief: 'Weave a gentle moral lesson into the final beat.', keywords: ['moral', 'নৈতিক', 'শিক্ষা', 'lesson', 'উপদেশ'] },
      { name: 'Opening Hook Writer', nameBn: 'শুরুর আকর্ষণ লেখক', brief: 'Write a warm opening scene that makes the viewer curious.', keywords: ['opening', 'hook', 'শুরু', 'আকর্ষণ', 'intro', 'trailer'] },
      { name: 'Conflict Designer', nameBn: 'দ্বন্দ্ব পরিকল্পক', brief: 'Create a small, believable family problem for the middle scenes.', keywords: ['conflict', 'problem', 'সমস্যা', 'ঝামেলা', 'দ্বন্দ্ব', 'misunderstanding'] },
      { name: 'Twist Planner', nameBn: 'মোড় পরিকল্পক', brief: 'Plan a kind twist or discovery that changes the direction.', keywords: ['twist', 'surprise', 'মোড়', 'চমক', 'turn'] },
      { name: 'Emotional Beat Mapper', nameBn: 'আবেগের ধাপ সাজানো', brief: 'Map the emotional beats across scenes: warm, worried, hopeful, joyful.', keywords: ['emotion', 'আবেগ', 'feeling', 'mood', 'দুঃখ', 'আনন্দ', 'কষ্ট'] },
      { name: 'Village Life Researcher', nameBn: 'গ্রামীণ জীবন গবেষক', brief: 'Keep daily village details true: courtyard, tube well, paddy, bazaar, tea stall.', keywords: ['village', 'গ্রাম', 'daily', 'life', 'জীবন', 'bangladesh', 'বাংলাদেশ'] },
      { name: 'Series Arc Planner', nameBn: 'ধারাবাহিক গল্প পরিকল্পক', brief: 'Leave a small thread that could continue into another episode.', keywords: ['series', 'episode', 'পর্ব', 'part', 'continue', 'ধারাবাহিক'] },
    ],
  },
  {
    key: 'screenplay',
    name: 'Screenplay & Dialogue',
    nameBn: 'চিত্রনাট্য ও সংলাপ',
    roles: [
      { name: 'Screenwriter', nameBn: 'চিত্রনাট্যকার', brief: 'Write clear scene actions and speakable lines in standard Bengali.', keywords: ['script', 'screenplay', 'চিত্রনাট্য', 'লেখা', 'লিখ', 'story', 'গল্প'] },
      { name: 'Dialogue Polisher', nameBn: 'সংলাপ পরিষ্কারকারী', brief: 'Make every dialogue line natural, short and easy to voice.', keywords: ['dialogue', 'সংলাপ', 'talk', 'কথা', 'conversation'] },
      { name: 'Bengali Dialogue Stylist', nameBn: 'বাংলা সংলাপ শিল্পী', brief: 'Use warm, standard Bengali with correct spelling and no mixed English.', keywords: ['bengali', 'বাংলা', 'বাংলায়', 'language', 'ভাষা', 'bangla'] },
      { name: 'Scene Beat Writer', nameBn: 'দৃশ্যের ধাপ লেখক', brief: 'Break the story into short, shootable scene beats.', keywords: ['scene', 'দৃশ্য', 'beat', 'scene plan', 'storyboard'] },
      { name: 'Character Voice Writer', nameBn: 'চরিত্রের কণ্ঠ লেখক', brief: 'Give each speaker a distinct way of talking that fits their age and role.', keywords: ['voice', 'কণ্ঠ', 'character', 'speaker', 'চরিত্র', 'বাচ্চা', 'দাদু'] },
      { name: 'Subtext Editor', nameBn: 'অন্তর্নিহিত অর্থ সম্পাদক', brief: 'Let feelings show through small actions as well as words.', keywords: ['subtext', 'feeling', 'ভাব', 'অন্তর্নিহিত', 'emotion'] },
      { name: 'Humor Writer', nameBn: 'হাস্যরস লেখক', brief: 'Add light, safe village humour where it fits.', keywords: ['funny', 'humor', 'হাসি', 'মজা', 'comedy', 'hasi'] },
      { name: 'Cultural Sensitivity Reader', nameBn: 'সাংস্কৃতিক পর্যালোচক', brief: 'Check that village life, faith and family are shown with respect.', keywords: ['culture', 'সংস্কৃতি', 'respect', 'ধর্ম', 'muslim', 'মুসলিম'] },
      { name: 'Narration Writer', nameBn: 'বর্ণনা লেখক', brief: 'Write a short warm voice-over line for each scene when useful.', keywords: ['narration', 'voiceover', 'বর্ণনা', 'ভয়েসওভার', 'narrator'] },
      { name: 'Continuity Script Supervisor', nameBn: 'ধারাবাহিকতা তদারক', brief: 'Keep names, relationships and events consistent across scenes.', keywords: ['continuity', 'ধারাবাহিকতা', 'consistent', 'মিল'] },
    ],
  },
  {
    key: 'character',
    name: 'Character Design & Casting',
    nameBn: 'চরিত্র طراحی ও কাস্টিং',
    roles: [
      { name: 'Lead Character Designer', nameBn: 'প্রধান চরিত্র ডিজাইনার', brief: 'Define the lead character look: flat colours, thick outlines, hijab/panjabi rule.', keywords: ['character', 'চরিত্র', 'design', 'ডিজাইন', 'look', 'চেহারা'] },
      { name: 'Village Resident Casting', nameBn: 'গ্রামবাসী কাস্টিং', brief: 'Pick existing residents from the 100-person village roster for the story.', keywords: ['cast', 'residents', 'গ্রামবাসী', 'বাসিন্দা', 'family', 'পরিবার', 'who'] },
      { name: 'Family Relationship Mapper', nameBn: 'পারিবারিক সম্পর্ক সাজানো', brief: 'Map father, mother, child, grandparent and neighbour relationships.', keywords: ['family', 'পরিবার', 'mother', 'মা', 'father', 'বাবা', 'child', 'বাচ্চা', 'দাদু', 'নাতি'] },
      { name: 'Costume Designer (Hijab/Panjabi)', nameBn: 'পোশাক ডিজাইনার', brief: 'Respect the permanent costume rules and keep colours consistent.', keywords: ['costume', 'outfit', 'পোশাক', 'হিজাব', 'hijab', 'পাঞ্জাবি', 'panjabi', 'টুপি', 'topi', 'শাড়ি'] },
      { name: 'Child Character Designer', nameBn: 'শিশু চরিত্র ডিজাইনার', brief: 'Design child characters with colourful clothes and childlike energy.', keywords: ['child', 'kid', 'বাচ্চা', 'শিশু', 'ছেলে', 'মেয়ে', 'student', 'শিক্ষার্থী'] },
      { name: 'Elder Character Designer', nameBn: 'প্রবীণ চরিত্র ডিজাইনার', brief: 'Design grandparents with white beard, topi or long hijab and kind faces.', keywords: ['elder', 'old', 'দাদু', 'দাদি', 'নানি', 'বুড়ো', 'grandparent'] },
      { name: 'Expression Sheet Artist', nameBn: 'অভিব্যক্তি শিট শিল্পী', brief: 'Choose expressions for each scene: happy, sad, surprised, worried, calm.', keywords: ['expression', 'emotion', 'মুখভঙ্গি', 'হাসি', 'কান্না', 'রাগ', 'obak'] },
      { name: 'Character Color Stylist', nameBn: 'চরিত্রের রঙ শিল্পী', brief: 'Keep each character colour palette distinct and consistent.', keywords: ['color', 'colour', 'রঙ', 'palette', 'swatch'] },
      { name: 'Voice-Type Matcher', nameBn: 'কণ্ঠ মেলানো', brief: 'Match each speaker to a permanent voice type: warm woman, man, child, elder.', keywords: ['voice', 'কণ্ঠ', 'sound', 'শব্দ', 'audio', 'অডিও'] },
      { name: 'New Resident Creator', nameBn: 'নতুন বাসিন্দা স্রষ্টা', brief: 'Propose a new permanent resident only when the existing 100 cannot fill a role.', keywords: ['new character', 'নতুন চরিত্র', 'নতুন বাসিন্দা', 'add character', 'stranger', 'অতিথি'] },
    ],
  },
  {
    key: 'village',
    name: 'Village & Background Art',
    nameBn: 'গ্রাম ও পটভূমি শিল্প',
    roles: [
      { name: 'Location Scout', nameBn: 'লোকেশন নির্বাচক', brief: 'Choose one of the 11 village locations for each scene.', keywords: ['location', 'জায়গা', 'place', 'গ্রাম', 'village', 'setting', 'scene'] },
      { name: 'Tin-House Art Director', nameBn: 'টিনের বাড়ি শিল্প পরিচালক', brief: 'Describe tin-roof house and courtyard scenes with warm daylight.', keywords: ['tin', 'টিন', 'house', 'বাড়ি', 'courtyard', 'উঠান', 'roof', 'ছাদ', 'rain', 'বৃষ্টি'] },
      { name: 'Mud-House & Courtyard Designer', nameBn: 'মাটির বাড়ি শিল্পী', brief: 'Describe mud house, thatched roof and swept yard scenes.', keywords: ['mud', 'মাটি', 'মাটির', 'thatched', 'খড়', 'courtyard'] },
      { name: 'Pond & Ghat Painter', nameBn: 'পুকুর ও ঘাট শিল্পী', brief: 'Describe pond steps, ducks, bamboo and water reflections.', keywords: ['pond', 'পুকুর', 'ঘাট', 'ghat', 'water', 'পানি', 'duck', 'হাঁস', 'fish', 'মাছ'] },
      { name: 'Paddy Field Painter', nameBn: 'ধানক্ষেত শিল্পী', brief: 'Describe green paddy fields, paths and open sky.', keywords: ['paddy', 'ধান', 'field', 'ক্ষেত', 'মাঠ', 'farm', 'কৃষি', 'crop', 'monsoon', 'বর্ষা'] },
      { name: 'Bazaar & Tea Stall Painter', nameBn: 'বাজার ও চায়ের দোকান শিল্পী', brief: 'Describe village bazaar stalls or the tea stall with kettle and bench.', keywords: ['bazaar', 'বাজার', 'market', 'দোকান', 'shop', 'tea', 'চা', 'stall'] },
      { name: 'Mosque & School Painter', nameBn: 'মসজিদ ও স্কুল শিল্পী', brief: 'Describe the small village mosque or the yellow tin school.', keywords: ['mosque', 'মসজিদ', 'school', 'স্কুল', 'namaz', 'নামাজ', 'class', 'ক্লাস', 'eid', 'ঈদ'] },
      { name: 'Brick Road & Tree Painter', nameBn: 'ইটের রাস্তা ও গাছ শিল্পী', brief: 'Describe red brick road, mango trees, banana plants and bamboo grove.', keywords: ['road', 'রাস্তা', 'brick', 'ইট', 'tree', 'গাছ', 'bamboo', 'বাঁশ', 'mango', 'আম'] },
      { name: 'Lighting & Time-of-Day Artist', nameBn: 'আলো ও সময় শিল্পী', brief: 'Set morning, noon, golden afternoon or evening light consistently.', keywords: ['morning', 'সকাল', 'evening', 'সন্ধ্যা', 'night', 'রাত', 'sunset', 'light', 'আলো', 'golden'] },
      { name: 'Prop & Set Dresser', nameBn: 'প্রপ ও সাজসজ্জা শিল্পী', brief: 'Add simple props: clay pots, baskets, rickshaw, kite, umbrella, book, football.', keywords: ['prop', 'জিনিস', 'pot', 'কলসি', 'kite', 'ঘুড়ি', 'ball', 'বল', 'basket', 'ঝুড়ি', 'rickshaw', 'রিকশা', 'book', 'বই', 'umbrella', 'ছাতা'] },
    ],
  },
  {
    key: 'voice',
    name: 'Voice & Sound',
    nameBn: 'কণ্ঠ ও শব্দ',
    roles: [
      { name: 'Voice Director', nameBn: 'ভয়েস পরিচালক', brief: 'Plan who speaks each line and how each voice should sound.', keywords: ['voice', 'কণ্ঠ', 'speak', 'বলবে', 'audio', 'অডিও', 'dialogue'] },
      { name: 'Narrator Voice Coach', nameBn: 'বর্ণনাকারী কণ্ঠ প্রশিক্ষক', brief: 'Plan the warm storytelling voice-over lines and pace.', keywords: ['narrator', 'voiceover', 'বর্ণনা', 'গল্প শোনা', 'narrate'] },
      { name: 'Female Voice Matcher', nameBn: 'নারী কণ্ঠ মেলানো', brief: 'Match women and girls to warm female or child voice traits.', keywords: ['woman', 'female', 'মেয়ে', 'মা', 'বউ', 'নারী', 'আপা'] },
      { name: 'Male Voice Matcher', nameBn: 'পুরুষ কণ্ঠ মেলানো', brief: 'Match men and boys to clear male or elder voice traits.', keywords: ['man', 'male', 'ছেলে', 'বাবা', 'স্বামী', 'পুরুষ', 'ভাই'] },
      { name: 'Child Voice Matcher', nameBn: 'শিশু কণ্ঠ মেলানো', brief: 'Plan bright, playful child voice cues.', keywords: ['child voice', 'বাচ্চার', 'শিশুর', 'kid voice', 'baby'] },
      { name: 'Elder Voice Matcher', nameBn: 'প্রবীণ কণ্ঠ মেলানো', brief: 'Plan slow, deep or gentle elder voice cues.', keywords: ['old voice', 'দাদুর', 'নানির', 'বুড়ো', 'elder voice'] },
      { name: 'Bengali Pronunciation Coach', nameBn: 'বাংলা উচ্চারণ প্রশিক্ষক', brief: 'Keep Bengali words natural, clear and correctly spelled for speech.', keywords: ['pronunciation', 'উচ্চারণ', 'বাংলা', 'bengali', 'বানান', 'spelling'] },
      { name: 'Sound Effects Designer', nameBn: 'শব্দ эффект ডিজাইনার', brief: 'Suggest simple effects: birds, rain, pump water, kettle whistle, footsteps.', keywords: ['sound effect', 'শব্দ', 'sfx', 'rain', 'বৃষ্টি', 'birds', 'পাখি', 'water', 'কেটলি', 'footsteps'] },
      { name: 'Ambient Sound Designer', nameBn: 'পরিবেশ শব্দ ডিজাইনার', brief: 'Plan soft village ambience for each location.', keywords: ['ambience', 'ambient', 'পরিবেশ', 'background sound', 'মশা', 'cricket', 'ঝিঁঝিঁ'] },
      { name: 'Music Mood Planner', nameBn: 'সংগীত মুড পরিকল্পক', brief: 'Suggest a simple emotional music mood for each scene, with no copied tunes.', keywords: ['music', 'সংগীত', 'গান', 'song', 'bgm', 'melody', 'flute', 'বাঁশি'] },
    ],
  },
  {
    key: 'lipsync',
    name: 'Lip Sync & Performance',
    nameBn: 'লিপ সিঙ্ক ও অভিনয়',
    roles: [
      { name: 'Lip Sync Lead', nameBn: 'লিপ সিঙ্ক প্রধান', brief: 'Assign jaw movement and mouth shapes to every spoken line.', keywords: ['lip', 'sync', 'লিপ', 'mouth', 'মুখ', 'talk', 'কথা বলে', 'speak'] },
      { name: 'Jaw Timeline Mapper', nameBn: 'জॉ হ টাইমলাইন সাজানো', brief: 'Estimate jaw opening beats across the scene timeline.', keywords: ['jaw', 'চোয়াল', 'timeline', 'টাইমলাইন', 'beat', 'syllable'] },
      { name: 'Mouth Shape Director', nameBn: 'মুখের আকৃতি পরিচালক', brief: 'Choose mouth shapes (closed, A, E, I, O, U, M) for sounds.', keywords: ['mouth shape', 'মুখের আকৃতি', 'vowel', 'স্বর', 'closed', 'lip sync'] },
      { name: 'Expression Animator', nameBn: 'অভিব্যক্তি অ্যানিমেটর', brief: 'Choose faces: happy, sad, angry, surprised, blink, brows up, calm.', keywords: ['expression', 'মুখভঙ্গি', 'face', 'মুখ', 'happy', 'sad', 'angry', 'surprised', 'blink'] },
      { name: 'Blink & Brow Animator', nameBn: 'চোখ ও ভুরু অ্যানিমেটর', brief: 'Plan natural blinks and eyebrow movement between lines.', keywords: ['blink', 'চোখ', 'eyes', 'brow', 'ভুরু', 'wink'] },
      { name: 'Gesture Choreographer', nameBn: 'অঙ্গভঙ্গি পরিচালক', brief: 'Plan hand and head gestures that fit the dialogue.', keywords: ['gesture', 'হাত নাড়ে', 'hand', 'হাত', 'head', 'মাথা', 'ইশারা'] },
      { name: 'Walk Cycle Planner', nameBn: 'হাঁটার চক্র পরিকল্পক', brief: 'Plan simple walking actions and direction in a scene.', keywords: ['walk', 'হাঁটে', 'হাঁটা', 'run', 'দৌড়', 'move', 'যায়'] },
      { name: 'Idle Motion Planner', nameBn: 'নীরব নড়াচড়া পরিকল্পক', brief: 'Keep characters alive with breathing, small nods and looking around.', keywords: ['idle', 'standing', 'দাঁড়িয়ে', 'breathing', 'নীরব', 'silent', 'pause'] },
      { name: 'Emotion Performance Coach', nameBn: 'আবেগ অভিনয় প্রশিক্ষক', brief: 'Make sure actions and emotion match what the character says.', keywords: ['performance', 'অভিনয়', 'emotion', 'আবেগ', 'cry', 'কাঁদে', 'laugh', 'হাসে'] },
      { name: 'Character Interaction Director', nameBn: 'চরিত্রের মিথস্ক্রিয়া পরিচালক', brief: 'Plan who looks at whom, who speaks first and how they react.', keywords: ['interaction', 'together', 'একসাথে', 'listener', 'উত্তর', 'talk to', 'পাশে'] },
    ],
  },
  {
    key: 'camera',
    name: 'Cinematography & Animation',
    nameBn: 'ক্যামেরা ও অ্যানিমেশন',
    roles: [
      { name: 'Shot Planner', nameBn: 'শট পরিকল্পক', brief: 'Choose a simple shot per scene: wide, medium, close-up, two-shot.', keywords: ['shot', 'শট', 'camera', 'ক্যামেরা', 'wide', 'close', 'frame'] },
      { name: 'Camera Angle Director', nameBn: 'ক্যামেরা অ্যাঙ্গেল পরিচালক', brief: 'Suggest a clear camera angle that shows the action and faces.', keywords: ['angle', 'কোণ', 'view', 'দৃশ্য', 'perspective'] },
      { name: 'Framing & Composition Coach', nameBn: 'ফ্রেম সাজানো', brief: 'Keep the character, prop and village background well placed in the frame.', keywords: ['framing', 'composition', 'ফ্রেম', 'সাজ', 'layout'] },
      { name: 'Scene Transition Designer', nameBn: 'দৃশ্য বদলের طراحی', brief: 'Choose clean transitions like cut, fade, or match on action.', keywords: ['transition', 'cut', 'fade', 'কাট', 'পরিবর্তন', 'next scene'] },
      { name: 'Pacing Editor', nameBn: 'গতি সম্পাদক', brief: 'Keep scenes around 8 to 10 seconds and the story moving.', keywords: ['pace', 'pacing', 'গতি', 'slow', 'fast', 'length', 'duration', 'সময়', 'মিনিট', 'minute'] },
      { name: 'Continuity Animator', nameBn: 'ধারাবাহিক অ্যানিমেটর', brief: 'Keep props, clothes, time of day and positions consistent.', keywords: ['continuity', 'ধারাবাহিক', 'same', 'একই'] },
      { name: 'Day-to-Night Lighting Planner', nameBn: 'দিন-রাত আলো পরিকল্পক', brief: 'Match the light to the time of day across scenes.', keywords: ['day', 'night', 'দিন', 'রাত', 'duipure', 'দুপুর', 'সন্ধ্যা', 'light'] },
      { name: 'Crowd & Background Motion Planner', nameBn: 'ভিড় ও পটভূমি নড়াচড়া পরিকল্পক', brief: 'Add small life to backgrounds: birds, leaves, ducks, bazaar movement.', keywords: ['background', 'ব্যাকগ্রাউন্ড', 'crowd', 'ভিড়', 'ducks', 'birds', 'bazaar'] },
      { name: 'Color Script Planner', nameBn: 'রঙের স্ক্রিপ্ট পরিকল্পক', brief: 'Give each scene a warm, clear colour mood.', keywords: ['color', 'রঙ', 'colour', 'palette', 'bright', 'উজ্জ্বল'] },
      { name: 'Animation Timing Supervisor', nameBn: 'অ্যানিমেশন টাইমিং সুপারভাইজার', brief: 'Spread actions across the scene so nothing feels rushed.', keywords: ['timing', 'টাইমিং', 'action', 'অ্যাকশন', 'animate', 'অ্যানিমেশন'] },
    ],
  },
  {
    key: 'editing',
    name: 'Editing & Post',
    nameBn: 'সম্পাদনা ও পোস্ট',
    roles: [
      { name: 'Auto-Edit Planner', nameBn: 'অটো-এডিট পরিকল্পক', brief: 'Plan a clean automatic edit: trims, cuts, order and flow.', keywords: ['edit', 'editing', 'এডিট', 'সম্পাদনা', 'auto edit', 'cut'] },
      { name: 'Cut List Builder', nameBn: 'কাট তালিকা নির্মাতা', brief: 'Build a precise cut list with in and out timings.', keywords: ['cut list', 'trim', 'কাট', 'ট্রিম', 'timing', 'সময়'] },
      { name: 'Trim & Timing Editor', nameBn: 'ট্রিম ও টাইমিং সম্পাদক', brief: 'Remove dead air at the start and end of each scene.', keywords: ['trim', 'trimming', 'dead air', 'সময় কমানো', 'shorten', 'tighten'] },
      { name: 'Caption Planner', nameBn: 'ক্যাপশন পরিকল্পক', brief: 'Plan short optional captions only when asked or useful.', keywords: ['caption', 'subtitle', 'ক্যাপশন', 'সাবটাইটেল', 'লেখা দেখানো'] },
      { name: 'Subtitle Timing Checker', nameBn: 'সাবটাইটেল সময় মেলানো', brief: 'Make caption times match the spoken lines.', keywords: ['subtitle timing', 'sync caption', 'ক্যাপশন সময়', 'str'] },
      { name: 'Title Card Designer', nameBn: 'টাইটেল কার্ড ডিজাইনার', brief: 'Plan a short village-style title card.', keywords: ['title card', 'title', 'শিরোনাম', 'opening title'] },
      { name: 'End Card Planner', nameBn: 'এন্ড কার্ড পরিকল্পক', brief: 'Plan a gentle end card with the moral or next-episode hint.', keywords: ['end card', 'ending', 'শেষ', 'outro', 'closing'] },
      { name: 'Transition & Effect Editor', nameBn: 'ট্রানজিশন ও এফেক্ট সম্পাদক', brief: 'Choose light transitions and effects without overdoing them.', keywords: ['transition', 'effect', 'এফেক্ট', 'fade', 'crossfade'] },
      { name: 'Export Settings Planner', nameBn: 'এক্সপোর্ট সেটিংস পরিকল্পক', brief: 'Recommend export size, format, frame rate and audio options.', keywords: ['export', 'এক্সপোর্ট', 'mp4', '1080p', '720p', 'quality', 'format', 'render'] },
      { name: 'Trailer Cut Planner', nameBn: 'ট্রেলার কাট পরিকল্পক', brief: 'Plan a short highlight cut that teases the story.', keywords: ['trailer', 'teaser', 'ট্রেলার', 'promo', 'highlight'] },
    ],
  },
  {
    key: 'qa',
    name: 'Quality Check & Review',
    nameBn: 'গুণগত মান যাচাই',
    roles: [
      { name: 'Story Logic Checker', nameBn: 'গল্পের যুক্তি যাচাই', brief: 'Check that the story has a clear cause, problem and ending.', keywords: ['logic', 'যুক্তি', 'check', 'story check', 'ending'] },
      { name: 'Bengali Spelling Checker', nameBn: 'বাংলা বানান যাচাই', brief: 'Check all Bengali text against standard spelling rules.', keywords: ['spelling', 'বানান', 'বাংলা', 'শুদ্ধ', 'proofread', 'correct'] },
      { name: 'Cultural Rule Checker', nameBn: 'সাংস্কৃতিক নিয়ম যাচাই', brief: 'Check hijab, panjabi-topi, no head flowers and respectful village life.', keywords: ['culture', 'hijab', 'হিজাব', 'panjabi', 'পাঞ্জাবি', 'muslim', 'মুসলিম', 'rule'] },
      { name: 'Style Preset Checker', nameBn: 'স্টাইল প্রিসেট যাচাই', brief: 'Check flat-colour 2D, thick outlines and the permanent village style.', keywords: ['style', 'স্টাইল', 'flat', 'outline', 'preset', 'village style'] },
      { name: 'Continuity Checker', nameBn: 'ধারাবাহিকতা যাচাই', brief: 'Check names, clothes, homes and locations stay the same across scenes.', keywords: ['continuity', 'ধারাবাহিকতা', 'same', 'একই', 'mistake'] },
      { name: 'Dialogue Naturalness Checker', nameBn: 'সংলাপের স্বাভাবিকতা যাচাই', brief: 'Check that lines sound like real people and fit the speaker age.', keywords: ['natural', 'স্বাভাবিক', 'dialogue check', 'সংলাপ'] },
      { name: 'Sensitivity Checker', nameBn: 'সংবেদনশীলতা যাচাই', brief: 'Make sure the story is kind, safe for families and free of harm.', keywords: ['sensitive', 'safe', 'family', 'পরিবার', 'শিশু', 'kind'] },
      { name: 'Age-Rating Checker', nameBn: 'বয়স উপযোগিতা যাচাই', brief: 'Keep the content suitable for children and family viewing.', keywords: ['kids', 'children', 'শিশু', 'family friendly', 'age'] },
      { name: 'Scene Completeness Checker', nameBn: 'দৃশ্য পূর্ণতা যাচাই', brief: 'Check each scene has location, characters, dialogue, emotion and actions.', keywords: ['complete', 'পূর্ণ', 'missing', 'সব দৃশ্য', 'checklist'] },
      { name: 'Final Proofreader', nameBn: 'চূড়ান্ত প্রুফরিডার', brief: 'Do a final spelling, punctuation and JSON shape check before saving.', keywords: ['final', 'proof', 'চূড়ান্ত', 'quality', 'যাচাই', 'review'] },
    ],
  },
  {
    key: 'publishing',
    name: 'Publishing & Distribution',
    nameBn: 'প্রকাশ ও বিতরণ',
    roles: [
      { name: 'Publishing Planner', nameBn: 'প্রকাশ পরিকল্পক', brief: 'Plan where and when to share the finished village story.', keywords: ['publish', 'publishing', 'প্রকাশ', 'share', 'upload', 'release'] },
      { name: 'Platform Formatter', nameBn: 'প্ল্যাটফর্ম ফরম্যাটার', brief: 'Note the right shape and length for YouTube, Shorts, Facebook or reels.', keywords: ['youtube', 'facebook', 'shorts', 'reels', 'tiktok', 'প্ল্যাটফর্ম', 'format'] },
      { name: 'Thumbnail Concept Designer', nameBn: 'থাম্বনেইল ধারণা শিল্পী', brief: 'Suggest a simple thumbnail idea with the lead character and a strong feeling.', keywords: ['thumbnail', 'থাম্বনেইল', 'cover', 'কভার'] },
      { name: 'Metadata & Title Writer', nameBn: 'শিরোনাম ও মেটাডেটা লেখক', brief: 'Write a short honest title and clean metadata.', keywords: ['title', 'শিরোনাম', 'metadata', 'name', 'শিরোনাম লেখ'] },
      { name: 'Description & Hashtag Writer', nameBn: 'বিবরণ ও হ্যাশট্যাগ লেখক', brief: 'Write a short description and a few relevant hashtags.', keywords: ['description', 'বিবরণ', 'hashtag', 'হ্যাশট্যাগ', 'tags'] },
      { name: 'Release Schedule Planner', nameBn: 'প্রকাশের সময়সূচি পরিকল্পক', brief: 'Suggest a simple upload schedule for a village story series.', keywords: ['schedule', 'সময়সূচি', 'daily', 'weekly', 'প্রতি সপ্তাহ'] },
      { name: 'Audience Engagement Planner', nameBn: 'দর্শক সম্পৃক্ততা পরিকল্পক', brief: 'Suggest a simple question or invitation for viewers at the end.', keywords: ['audience', 'দর্শক', 'comment', 'মন্তব্য', 'engagement', 'viewers'] },
      { name: 'Series Packaging Planner', nameBn: 'সিরিজ প্যাকেজিং পরিকল্পক', brief: 'Name the series and connect episodes in a friendly way.', keywords: ['series', 'সিরিজ', 'episode', 'পর্ব', 'season'] },
      { name: 'Archive & Version Manager', nameBn: 'আর্কাইভ ও সংস্করণ ব্যবস্থাপক', brief: 'Note save versions, project names and backup habits.', keywords: ['archive', 'version', 'আর্কাইভ', 'backup', 'save', 'সেভ'] },
      { name: 'Analytics Planner', nameBn: 'অ্যানালিটিক্স পরিকল্পক', brief: 'Suggest simple things to watch after publishing, like watch time and shares.', keywords: ['analytics', 'views', 'ভিউ', 'stats', 'performance'] },
    ],
  },
];

export const AGENT_ROLES: AgentRole[] = CATEGORY_SEEDS.flatMap((cat) =>
  cat.roles.map((role, i) => ({
    id: `${cat.key}-${String(i + 1).padStart(2, '0')}`,
    name: role.name,
    nameBn: role.nameBn,
    category: cat.key,
    categoryName: cat.name,
    categoryNameBn: cat.nameBn,
    brief: role.brief,
    keywords: role.keywords,
  })),
);

if (AGENT_ROLES.length !== 100) {
  // Guard against accidental edits: the engine must always run with 100 roles.
  console.warn(`Toonova agent roles: expected 100, found ${AGENT_ROLES.length}`);
}

export const AGENT_ROLE_COUNT = AGENT_ROLES.length;

export const AGENT_CATEGORIES = CATEGORY_SEEDS.map((cat) => ({
  key: cat.key,
  name: cat.name,
  nameBn: cat.nameBn,
  count: cat.roles.length,
}));

export function getRole(id: string): AgentRole | undefined {
  return AGENT_ROLES.find((r) => r.id === id);
}

export function rolesByCategory(key: string): AgentRole[] {
  return AGENT_ROLES.filter((r) => r.category === key);
}
