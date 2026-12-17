// SH Match Centre. Known UI labels plus structured delivery outcomes.
const rows=[
 ['hi','हिन्दी','मैच चुनें|जानकारी|खेलने वाली एकादश|कमेंट्री|लाइव|स्कोरकार्ड|ग्राफ़|अंक तालिका|आगामी मैच|नतीजे|मौसम|टॉस|पिच|लक्ष्य|वर्तमान रन रेट|ज़रूरी रन रेट|अंपायर|मैच रेफ़री|मुख्य कोच|टीम प्रबंधक','गेंद|कोई रन नहीं|रन|चौका|छक्का|विकेट|वाइड|नो-बॉल|लेग बाई|बाई|नतीजा उपलब्ध नहीं|बोल्ड|कैच|कैच एंड बोल्ड|एलबीडब्ल्यू|रन आउट|स्टंप आउट|हिट विकेट|रिटायर्ड आउट|क्षेत्ररक्षण में बाधा|टाइम आउट'],
 ['ta','தமிழ்','போட்டியைத் தேர்ந்தெடுக்கவும்|தகவல்|விளையாடும் பதினொன்று|வர்ணனை|நேரலை|ஸ்கோர் அட்டை|வரைபடங்கள்|புள்ளிப் பட்டியல்|வரவிருக்கும் போட்டிகள்|முடிவுகள்|வானிலை|நாணயச் சுழற்சி|ஆடுகளம்|இலக்கு|தற்போதைய ரன் விகிதம்|தேவையான ரன் விகிதம்|நடுவர்கள்|போட்டி நடுவர்|தலைமைப் பயிற்சியாளர்|அணி மேலாளர்','பந்து|ரன் இல்லை|ரன்|பவுண்டரி|சிக்ஸர்|விக்கெட்|வைட்|நோ-பால்|லெக் பை|பை|முடிவு கிடைக்கவில்லை|போல்டு|கேட்ச்|பந்துவீச்சாளரின் கேட்ச்|எல்பிடபிள்யூ|ரன் அவுட்|ஸ்டம்பிங்|ஹிட் விக்கெட்|விலகி அவுட்|களத்தடுப்பில் குறுக்கீடு|நேரம் கடந்ததால் அவுட்'],
 ['kn','ಕನ್ನಡ','ಪಂದ್ಯವನ್ನು ಆಯ್ಕೆಮಾಡಿ|ಮಾಹಿತಿ|ಆಡುವ ಹನ್ನೊಂದು|ವೀಕ್ಷಕ ವಿವರಣೆ|ನೇರ ಪ್ರಸಾರ|ಸ್ಕೋರ್‌ಕಾರ್ಡ್|ನಕ್ಷೆಗಳು|ಅಂಕಪಟ್ಟಿ|ಮುಂಬರುವ ಪಂದ್ಯಗಳು|ಫಲಿತಾಂಶಗಳು|ಹವಾಮಾನ|ಟಾಸ್|ಪಿಚ್|ಗುರಿ|ಪ್ರಸ್ತುತ ರನ್ ದರ|ಅಗತ್ಯ ರನ್ ದರ|ಅಂಪೈರ್‌ಗಳು|ಪಂದ್ಯದ ತೀರ್ಪುಗಾರ|ಮುಖ್ಯ ತರಬೇತುದಾರ|ತಂಡದ ವ್ಯವಸ್ಥಾಪಕ','ಎಸೆತ|ರನ್ ಇಲ್ಲ|ರನ್|ಬೌಂಡರಿ|ಸಿಕ್ಸರ್|ವಿಕೆಟ್|ವೈಡ್|ನೋ ಬಾಲ್|ಲೆಗ್ ಬೈ|ಬೈ|ಫಲಿತಾಂಶ ಲಭ್ಯವಿಲ್ಲ|ಬೌಲ್ಡ್|ಕ್ಯಾಚ್|ಬೌಲರ್ ಹಿಡಿದ ಕ್ಯಾಚ್|ಎಲ್‌ಬಿಡಬ್ಲ್ಯು|ರನ್ ಔಟ್|ಸ್ಟಂಪ್ಡ್|ಹಿಟ್ ವಿಕೆಟ್|ನಿವೃತ್ತ ಔಟ್|ಕ್ಷೇತ್ರರಕ್ಷಣೆಗೆ ಅಡ್ಡಿ|ಸಮಯ ಮೀರಿದ ಔಟ್'],
 ['ml','മലയാളം','മത്സരം തിരഞ്ഞെടുക്കുക|വിവരങ്ങൾ|കളിക്കുന്ന പതിനൊന്ന്|വിവരണം|തത്സമയം|സ്കോർകാർഡ്|രേഖാചിത്രങ്ങൾ|പോയിന്റ് പട്ടിക|വരാനിരിക്കുന്ന മത്സരങ്ങൾ|ഫലങ്ങൾ|കാലാവസ്ഥ|ടോസ്|പിച്ച്|ലക്ഷ്യം|നിലവിലെ റൺ നിരക്ക്|ആവശ്യമായ റൺ നിരക്ക്|അമ്പയർമാർ|മത്സര റഫറി|മുഖ്യ പരിശീലകൻ|ടീം മാനേജർ','പന്ത്|റൺ ഇല്ല|റൺ|ഫോർ|സിക്സ്|വിക്കറ്റ്|വൈഡ്|നോ ബോൾ|ലെഗ് ബൈ|ബൈ|ഫലം ലഭ്യമല്ല|ബൗൾഡ്|ക്യാച്ച്|ബൗളർ എടുത്ത ക്യാച്ച്|എൽബിഡബ്ല്യു|റൺ ഔട്ട്|സ്റ്റംപ്ഡ്|ഹിറ്റ് വിക്കറ്റ്|പിന്മാറി ഔട്ട്|ഫീൽഡിംഗിന് തടസ്സം|സമയപരിധി കഴിഞ്ഞ് ഔട്ട്'],
 ['bn','বাংলা','ম্যাচ বেছে নিন|তথ্য|একাদশ|ধারাবিবরণী|সরাসরি|স্কোরকার্ড|লেখচিত্র|পয়েন্ট তালিকা|আসন্ন ম্যাচ|ফলাফল|আবহাওয়া|টস|পিচ|লক্ষ্য|বর্তমান রান রেট|প্রয়োজনীয় রান রেট|আম্পায়ার|ম্যাচ রেফারি|প্রধান কোচ|দলের ম্যানেজার','বল|কোনো রান নেই|রান|চার|ছয়|উইকেট|ওয়াইড|নো বল|লেগ বাই|বাই|ফলাফল পাওয়া যায়নি|বোল্ড|ক্যাচ|বোলারের ক্যাচ|এলবিডব্লিউ|রান আউট|স্টাম্পড|হিট উইকেট|অবসর নিয়ে আউট|ফিল্ডিংয়ে বাধা|সময় পেরিয়ে আউট'],
 ['mr','मराठी','सामना निवडा|माहिती|खेळणारे अकरा|समालोचन|थेट|धावफलक|आलेख|गुणतालिका|आगामी सामने|निकाल|हवामान|नाणेफेक|खेळपट्टी|लक्ष्य|सध्याची धावगती|आवश्यक धावगती|पंच|सामना रेफरी|मुख्य प्रशिक्षक|संघ व्यवस्थापक','चेंडू|धाव नाही|धावा|चौकार|षटकार|बळी|वाइड|नो-बॉल|लेग बाय|बाय|निकाल उपलब्ध नाही|त्रिफळाचीत|झेलबाद|गोलंदाजाचा झेल|पायचीत|धावबाद|यष्टीचीत|हिट विकेट|निवृत्त होऊन बाद|क्षेत्ररक्षणात अडथळा|वेळ संपल्यामुळे बाद']
];
const labelKeys='Select Match|Info|Playing XI|Commentary|Live|Scorecard|Graphs|Points Table|Upcoming|Results|Weather|Toss|Pitch|Target|CRR|RRR|Umpires|Referee|Head Coach|Team Manager'.split('|');
const ballKeys='delivery|dot|runs|four|six|wicket|wide|noBall|legBye|bye|unknown|bowled|caught|caught and bowled|lbw|run out|stumped|hit wicket|retired out|obstructing the field|timed out'.split('|');
const zip=(keys, s)=>Object.fromEntries(keys.map((key,i)=>[key,s.split('|')[i]]));
export const supportedLocales=[['en','English'],['te','తెలుగు'],...rows.map(([lang,title])=>[lang,title])];
export const localeLabels=Object.fromEntries(rows.map(([id,,ui])=>[id,zip(labelKeys,ui)]));
const deliveryLabels=Object.fromEntries(rows.map(([id,,,words])=>[id,zip(ballKeys,words)]));
const aliases={'Match Info':'Info','Live Score':'Live','Upcoming Matches':'Upcoming','Recent Results':'Results','Over by Over':'Overs','Head Coaches':'Head Coach','Team Managers':'Team Manager','Match Referee':'Referee'};
const own=(obj,k)=>obj&&Object.hasOwn(obj,k)?obj[k]:undefined;
const extraKeys=['Language','Close','Player profile sections','Batting','Bowling','Career','News','Over','End of over','Score','Innings','Runs','Wickets','Ball-by-ball commentary','3D Cricket Ground Cutaway','Additional languages: some labels and provider text may remain in English.'];
const extras={
hi:'भाषा|बंद करें|खिलाड़ी प्रोफ़ाइल के भाग|बल्लेबाज़ी|गेंदबाज़ी|करियर|समाचार|ओवर|ओवर समाप्त|स्कोर|पारी|रन|विकेट|गेंद-दर-गेंद कमेंट्री|क्रिकेट मैदान का त्रिआयामी चित्र|कुछ लेबल और फ़ीड का पाठ अंग्रेज़ी में रह सकता है।',
ta:'மொழி|மூடு|வீரர் சுயவிவரப் பகுதிகள்|பேட்டிங்|பந்துவீச்சு|விளையாட்டு வாழ்க்கை|செய்திகள்|ஓவர்|ஓவர் முடிவு|ஸ்கோர்|இன்னிங்ஸ்|ரன்கள்|விக்கெட்டுகள்|பந்துக்குப் பந்து வர்ணனை|கிரிக்கெட் மைதானத்தின் முப்பரிமாண விளக்கப்படம்|சில குறிச்சொற்களும் தரவூட்ட உரையும் ஆங்கிலத்தில் இருக்கலாம்.',
kn:'ಭಾಷೆ|ಮುಚ್ಚಿ|ಆಟಗಾರರ ವಿವರದ ವಿಭಾಗಗಳು|ಬ್ಯಾಟಿಂಗ್|ಬೌಲಿಂಗ್|ಕ್ರೀಡಾ ಜೀವನ|ಸುದ್ದಿ|ಓವರ್|ಓವರ್ ಅಂತ್ಯ|ಸ್ಕೋರ್|ಇನ್ನಿಂಗ್ಸ್|ರನ್‌ಗಳು|ವಿಕೆಟ್‌ಗಳು|ಎಸೆತದ ವಿವರಣೆ|ಕ್ರಿಕೆಟ್ ಮೈದಾನದ ತ್ರಿಮಿತೀಯ ಚಿತ್ರ|ಕೆಲವು ಲೇಬಲ್‌ಗಳು ಮತ್ತು ಫೀಡ್ ಪಠ್ಯ ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿರಬಹುದು.',
ml:'ഭാഷ|അടയ്ക്കുക|കളിക്കാരന്റെ പ്രൊഫൈൽ വിഭാഗങ്ങൾ|ബാറ്റിങ്|ബൗളിങ്|കരിയർ|വാർത്തകൾ|ഓവർ|ഓവർ അവസാനിച്ചു|സ്കോർ|ഇന്നിങ്സ്|റൺസ്|വിക്കറ്റുകൾ|പന്ത് തിരിച്ചുള്ള വിവരണം|ക്രിക്കറ്റ് മൈതാനത്തിന്റെ ത്രിമാന ചിത്രം|ചില ലേബലുകളും ഫീഡ് വിവരങ്ങളും ഇംഗ്ലീഷിൽ തുടരാം.',
bn:'ভাষা|বন্ধ করুন|খেলোয়াড়ের প্রোফাইল বিভাগ|ব্যাটিং|বোলিং|ক্যারিয়ার|খবর|ওভার|ওভার শেষ|স্কোর|ইনিংস|রান|উইকেট|বল ধরে ধারাবিবরণী|ক্রিকেট মাঠের ত্রিমাত্রিক চিত্র|কিছু লেবেল ও ফিডের লেখা ইংরেজিতে থাকতে পারে।',
mr:'भाषा|बंद करा|खेळाडूच्या प्रोफाइलचे विभाग|फलंदाजी|गोलंदाजी|कारकीर्द|बातम्या|षटक|षटक संपले|धावसंख्या|डाव|धावा|बळी|चेंडूनुसार समालोचन|क्रिकेट मैदानाचे त्रिमितीय चित्र|काही लेबले आणि फीडमधील मजकूर इंग्रजीत राहू शकतो.'
};
for(const [id,words] of Object.entries(extras))Object.assign(localeLabels[id],zip(extraKeys,words));
const contextRows={
 hi:['रन','विकेट','{n} लगातार डॉट गेंदें।','{b} गेंदों पर {n} रन चाहिए।','गेंद के बाद स्कोर: {s}'],
 ta:['ரன்','விக்கெட்','தொடர்ந்து {n} டாட் பந்துகள்.','{b} பந்துகளில் {n} ரன்கள் தேவை.','இந்தப் பந்துக்குப் பிறகு ஸ்கோர்: {s}'],
 kn:['ರನ್','ವಿಕೆಟ್','ಸತತ {n} ಡಾಟ್ ಎಸೆತಗಳು.','{b} ಎಸೆತಗಳಲ್ಲಿ {n} ರನ್‌ಗಳು ಬೇಕು.','ಈ ಎಸೆತದ ನಂತರದ ಸ್ಕೋರ್: {s}'],
 ml:['റൺ','വിക്കറ്റ്','തുടർച്ചയായി {n} ഡോട്ട് പന്തുകൾ.','{b} പന്തിൽ നിന്ന് {n} റൺസ് വേണം.','ഈ പന്തിന് ശേഷമുള്ള സ്കോർ: {s}'],
 bn:['রান','উইকেট','টানা {n}টি ডট বল।','{b} বলে {n} রান দরকার।','এই বলের পর স্কোর: {s}'],
 mr:['धाव','बळी','सलग {n} निर्धाव चेंडू.','{b} चेंडूंत {n} धावा हव्यात.','या चेंडूनंतर धावसंख्या: {s}']
};
for(const [id,[run,wicket]] of Object.entries(contextRows))Object.assign(localeLabels[id],{Run:run,Wicket:wicket});
export function translateDeliveryContext(lang,context,score){
 if(lang==null||lang==='en'||lang==='te'){
  const n=context?.dotStreak, c=context?.chase;
  const te=lang==='te';
  return [n?(te?n+' వరుస డాట్ బంతులు.':n+' consecutive dot balls.'):'',
   c?(te?c.left+' బంతుల్లో '+c.needed+' పరుగులు కావాలి.':c.needed+' needed from '+c.left+(c.left===1?' ball.':' balls.')):'',
   score?(te?'ఈ బంతి తర్వాత స్కోరు: ':'Score after the ball: ')+score+'.':''].filter(Boolean).join(' ');
 }
 const row=own(contextRows,lang);
 if(!row)return '';
 const [, ,dot,chase,after]=row;
 return [context?.dotStreak?dot.replace('{n}',context.dotStreak):'',
  context?.chase?chase.replace('{n}',context.chase.needed).replace('{b}',context.chase.left):'',
  score?after.replace('{s}',score):''].filter(Boolean).join(' ');
}
for(const known of Object.values(localeLabels)) for(const key of Object.keys(known))known[key.toLowerCase()]=known[key];
Object.assign(aliases,{'Upcoming fixtures':'Upcoming','Recent results':'Results','Series points table':'Points Table','Match info':'Info','Match charts':'Graphs','Innings scorecards':'Scorecard','Playing XI & squads':'Playing XI','Playing XI and squads':'Playing XI'});
export function localizedLabel(lang,en,te=en){
 if(lang==='te')return te??en;
 return own(own(localeLabels,lang),en)??own(own(localeLabels,lang),String(en).trim().toLowerCase())??own(own(localeLabels,lang),own(aliases,en))??en;
}
const whole=n=>typeof n==='string'&&/^\d+$/.test(n.trim())||typeof n==='number'&&Number.isSafeInteger(n)&&n>=0?Number.isSafeInteger(+n)?+n:null:null;
const name=v=>{const n=typeof v==='string'?v:v?.name;return typeof n==='string'&&/^[\p{L}\p{M}\p{N} .’'_-]{1,100}$/u.test(n.trim())?n.trim():''};
export function translateDelivery(lang,b={},words={}){
 const l=own(deliveryLabels,lang);
 if(!l)return (lang==='te'?words?.te:words?.en)??'';
 const bowler=name(b.bowler), batter=name(b.batsman)||name(b.batter)||name(b.striker);
 const from=[bowler,batter].filter(Boolean).join(' → ')||l.delivery;
 const a=whole(b.batsmanRuns??b.runsBat), e=whole(b.extras??b.extraRuns);
 const runs=whole(b.runs)??whole(b.r)??(a!=null&&e!=null?a+e:null);
 const x=String(b.xtype??b.extraType??'').toLowerCase();
 const wd=b.wide===true||b.wd===true||['wide','w','wd'].includes(x);
 const nb=b.noBall===true||b.noball===true||b.nb===true||['no-ball','noball','nb'].includes(x);
 const lb=['lb','legbye','leg-bye'].includes(x), bye=['b','bye'].includes(x);
 const extra=wd?(runs>1?runs+' ':'')+l.wide:nb?l.noBall:lb||bye?[runs,lb?l.legBye:l.bye].filter(v=>v!=null).join(' '):'';
 const hit=!wd&&!lb&&!bye&&(b.four===true)!==(b.six===true)?(b.four===true?l.four:l.six):'';
 const kind=String(b.kind??b.wicketType??'').trim().toLowerCase().replace(/[-_]+/g,' ').replace(/^runout$/,'run out');
 const fielder=name(b.fielder)||name(b.caughtBy)||name(b.runOutBy);
 const credited=/^(caught|run out|stumped)$/.test(kind)&&fielder?' ('+fielder+')':'';
 const wicket=b.wicket===true||b.isWicket===true||b.w===1||b.w===true;
 const qualified=own(l,kind)&&ballKeys.indexOf(kind)>=11?l[kind]:'';
 const result=wicket?[l.wicket+(qualified?'! '+qualified:'')+credited,extra].filter(Boolean).join(' · '):
  hit?[hit+'!',extra].filter(Boolean).join(' · '):extra?[extra,nb&&runs>1?runs+' '+l.runs:''].filter(Boolean).join(' · '):
  runs==null?l.unknown:runs===0?l.dot:runs+' '+(lang==='mr'&&runs===1?'धाव':l.runs);
 return from+' · '+result;
}
