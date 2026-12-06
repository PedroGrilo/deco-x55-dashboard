// Time zones the Deco accepts, as its own web UI lists them (admin/device?form=timesetting).
// region -> standard UTC offset in minutes; a third item is the display name when it differs.
export const TIMEZONES: Record<string, [region: string, offset: number, label?: string][]> = {
  Asia: [
    ["Aden", 180], ["Almaty", 360], ["Amman", 120], ["Anadyr", 720], ["Aqtau", 300], ["Aqtobe", 300], ["Ashgabat", 300], ["Atyrau", 300],
    ["Baghdad", 180], ["Bahrain", 180], ["Baku", 260], ["Bangkok", 420], ["Barnaul", 420], ["Beirut", 120], ["Bishkek", 360], ["Brunei", 480],
    ["Chita", 540], ["Choibalsan", 480], ["Colombo", 330], ["Damascus", 120], ["Dhaka", 360], ["Dili", 540], ["Dubai", 240], ["Dushanbe", 300],
    ["Famagusta", 120], ["Gaza", 120], ["Hebron", 120], ["Ho_Chi_Minh", 420], ["Hong_Kong", 480], ["Hovd", 420], ["Irkutsk", 480], ["Jakarta", 420],
    ["Jayapura", 540], ["Jerusalem", 120], ["Kabul", 270], ["Kamchatka", 720], ["Karachi", 300], ["Kathmandu", 345], ["Khandyga", 540],
    ["Kolkata", 330], ["Krasnoyarsk", 420], ["Kuala_Lumpur", 480], ["Kuching", 480], ["Kuwait", 180], ["Macau", 480], ["Magadan", 660],
    ["Makassar", 480], ["Manila", 480], ["Muscat", 240], ["Nicosia", 120], ["Novokuznetsk", 420], ["Novosibirsk", 420], ["Omsk", 360], ["Oral", 300],
    ["Phnom_Penh", 420], ["Pontianak", 420], ["Pyongyang", 540], ["Qatar", 180], ["Qostanay", 360], ["Qyzylorda", 360], ["Riyadh", 180],
    ["Sakhalin", 660], ["Samarkand", 300], ["Seoul", 540], ["Shanghai", 480], ["Singapore", 480], ["Srednekolymsk", 660], ["Taipei", 480],
    ["Tashkent", 300], ["Tbilisi", 240], ["Tehran", 210], ["Thimphu", 360], ["Tokyo", 540], ["Tomsk", 420], ["Ulaanbaatar", 480], ["Urumqi", 360],
    ["Ust-Nera", 600], ["Vientiane", 420], ["Vladivostok", 600], ["Yakutsk", 540], ["Yangon", 390], ["Yekaterinburg", 300], ["Yerevan", 260]
  ],
  Europe: [
    ["Amsterdam", 60], ["Andorra", 60], ["Astrakhan", 240], ["Athens", 120], ["Belgrade", 60], ["Berlin", 60], ["Bratislava", 60], ["Brussels", 60],
    ["Bucharest", 120], ["Budapest", 60], ["Busingen", 60], ["Chisinau", 120], ["Copenhagen", 60], ["Dublin", 0], ["Gibraltar", 60], ["Guernsey", 0],
    ["Helsinki", 120], ["Isle_of_Man", 0], ["Istanbul", 180], ["Jersey", 0], ["Kaliningrad", 120], ["Kiev", 120, "Kyiv"], ["Kirov", 180],
    ["Lisbon", 0], ["Ljubljana", 60], ["London", 0], ["Luxembourg", 60], ["Madrid", 60], ["Malta", 60], ["Mariehamn", 120], ["Minsk", 180],
    ["Monaco", 60], ["Moscow", 180], ["Oslo", 60], ["Paris", 60], ["Podgorica", 60], ["Prague", 60], ["Riga", 120], ["Rome", 60], ["Samara", 240],
    ["San_Marino", 60], ["Sarajevo", 60], ["Saratov", 240], ["Simferopol", 180], ["Skopje", 60], ["Sofia", 120], ["Stockholm", 60], ["Tallinn", 120],
    ["Tirane", 60], ["Ulyanovsk", 240], ["Uzhgorod", 120], ["Vaduz", 120], ["Vatican", 60], ["Vienna", 60], ["Vilnius", 120], ["Volgograd", 240],
    ["Warsaw", 60], ["Zagreb", 60], ["Zaporozhye", 120], ["Zurich", 60]
  ],
  America: [
    ["Adak", -600], ["Anchorage", -540], ["Anguilla", -240], ["Antigua", -240], ["Araguaina", -180], ["Argentina/Buenos_Aires", -180],
    ["Argentina/Catamarca", -180], ["Argentina/Cordoba", -180], ["Argentina/Jujuy", -180], ["Argentina/La_Rioja", -180], ["Argentina/Mendoza", -180],
    ["Argentina/Rio_Gallegos", -180], ["Argentina/Salta", -180], ["Argentina/San_Juan", -180], ["Argentina/San_Luis", -180],
    ["Argentina/Tucuman", -180], ["Argentina/Ushuaia", -180], ["Aruba", -240], ["Asuncion", -240], ["Atikokan", -300], ["Bahia", -180],
    ["Bahia_Banderas", -360], ["Barbados", -240], ["Belem", -180], ["Belize", -360], ["Blanc-Sablon", -240], ["Boa_Vista", -240], ["Bogota", -300],
    ["Boise", -420], ["Cambridge_Bay", -420], ["Campo_Grande", -240], ["Cancun", -300], ["Caracas", -240], ["Cayenne", -180], ["Cayman", -300],
    ["Chicago", -360], ["Chihuahua", -420], ["Costa_Rica", -360], ["Creston", -420], ["Cuiaba", -240], ["Curacao", -240], ["Danmarkshavn", 0],
    ["Dawson", -480], ["Dawson_Creek", -420], ["Denver", -420], ["Detroit", -300], ["Dominica", -240], ["Edmonton", -420], ["Eirunepe", -300],
    ["El_Salvador", -360], ["Fort_Nelson", -420], ["Fortaleza", -180], ["Glace_Bay", -240], ["Goose_Bay", -240], ["Grand_Turk", -300],
    ["Grenada", -240], ["Guadeloupe", -240], ["Guatemala", -360], ["Guayaquil", -300], ["Guyana", -240], ["Halifax", -240], ["Havana", -300],
    ["Hermosillo", -420], ["Indiana/Indianapolis", -300], ["Indiana/Knox", -360], ["Indiana/Marengo", -300], ["Indiana/Petersburg", -300],
    ["Indiana/Tell_City", -360], ["Indiana/Vevay", -300], ["Indiana/Vincennes", -300], ["Indiana/Winamac", -300], ["Inuvik", -420],
    ["Iqaluit", -300], ["Jamaica", -300], ["Juneau", -540], ["Kentucky/Louisville", -300], ["Kentucky/Monticello", -300], ["Kralendijk", -240],
    ["La_Paz", -240], ["Lima", -300], ["Los_Angeles", -480], ["Lower_Princes", -240], ["Maceio", -180], ["Managua", -360], ["Manaus", -240],
    ["Marigot", -240], ["Martinique", -240], ["Matamoros", -360], ["Mazatlan", -420], ["Menominee", -360], ["Merida", -360], ["Metlakatla", -540],
    ["Mexico_City", -360], ["Miquelon", -180], ["Moncton", -240], ["Monterrey", -360], ["Montevideo", -180], ["Montserrat", -240], ["Nassau", -300],
    ["New_York", -300], ["Nipigon", -300], ["Nome", -540], ["Noronha", -120], ["North_Dakota/Beulah", -360], ["North_Dakota/Center", -360],
    ["North_Dakota/New_Salem", -360], ["Nuuk", -180], ["Ojinaga", -420], ["Panama", -300], ["Pangnirtung", -300], ["Paramaribo", -180],
    ["Phoenix", -420], ["Port-au-Prince", -300], ["Port_of_Spain", -240], ["Porto_Velho", -240], ["Puerto_Rico", -240], ["Punta_Arenas", -180],
    ["Rainy_River", -360], ["Rankin_Inlet", -360], ["Recife", -180], ["Regina", -360], ["Resolute", -360], ["Rio_Branco", -300], ["Santarem", -180],
    ["Santiago", -240], ["Santo_Domingo", -240], ["Sao_Paulo", -180], ["Scoresbysund", -60], ["Sitka", -540], ["St_Barthelemy", -240],
    ["St_Johns", -210], ["St_Kitts", -240], ["St_Lucia", -240], ["St_Thomas", -240], ["St_Vincent", -240], ["Swift_Current", -360],
    ["Tegucigalpa", -360], ["Thule", -240], ["Thunder_Bay", -300], ["Tijuana", -480], ["Toronto", -300], ["Tortola", -240], ["Vancouver", -480],
    ["Whitehorse", -480], ["Winnipeg", -360], ["Yakutat", -540], ["Yellowknife", -420]
  ],
  Australia: [
    ["Adelaide", 570], ["Brisbane", 600], ["Broken_Hill", 570], ["Currie", 600], ["Darwin", 570], ["Eucla", 525], ["Hobart", 600], ["Lindeman", 600],
    ["Lord_Howe", 630], ["Melbourne", 600], ["Perth", 480], ["Sydney", 600]
  ],
  Africa: [
    ["Abidjan", 0], ["Accra", 0], ["Addis_Ababa", 180], ["Algiers", 60], ["Asmara", 180], ["Bamako", 0], ["Bangui", 60], ["Banjul", 0],
    ["Bissau", 0], ["Blantyre", 120], ["Brazzaville", 60], ["Bujumbura", 120], ["Cairo", 120], ["Casablanca", 60], ["Ceuta", 60], ["Conakry", 0],
    ["Dakar", 0], ["Dar_es_Salaam", 180], ["Djibouti", 180], ["Douala", 60], ["El_Aaiun", 60], ["Freetown", 0], ["Gaborone", 120], ["Harare", 120],
    ["Johannesburg", 120], ["Juba", 180], ["Kampala", 180], ["Khartoum", 120], ["Kigali", 120], ["Kinshasa", 60], ["Lagos", 60], ["Libreville", 60],
    ["Lome", 0], ["Luanda", 60], ["Lubumbashi", 120], ["Lusaka", 120], ["Malabo", 60], ["Maputo", 120], ["Maseru", 120], ["Mbabane", 120],
    ["Mogadishu", 180], ["Monrovia", 0], ["Nairobi", 180], ["Ndjamena", 60], ["Niamey", 60], ["Nouakchott", 0], ["Ouagadougou", 0],
    ["Porto-Novo", 60], ["Sao_Tome", 60], ["Tripoli", 120], ["Tunis", 60], ["Windhoek", 120]
  ],
  Antarctica: [
    ["Casey", 480], ["Davis", 420], ["DumontDUrville", 600], ["Macquarie", 660], ["Mawson", 300], ["Palmer", -180], ["Rothera", -180],
    ["Syowa", 180], ["Troll", 0], ["Vostok", 360]
  ],
  Pacific: [
    ["Apia", 780], ["Auckland", 720, "Wellington"], ["Bougainville", 660], ["Chatham", 765], ["Chuuk", 600], ["Easter", -360], ["Efate", 660],
    ["Enderbury", 780], ["Fakaofo", 780], ["Fiji", 720], ["Funafuti", 720], ["Galapagos", -360], ["Gambier", -540], ["Guadalcanal", 660],
    ["Guam", 600], ["Honolulu", -600], ["Kiritimati", 840], ["Kosrae", 660], ["Kwajalein", 720], ["Majuro", 720], ["Marquesas", -570],
    ["Midway", -660], ["Nauru", 720], ["Niue", -660], ["Norfolk", 660], ["Noumea", 660], ["Pago_Pago", -660], ["Palau", 540], ["Pitcairn", -480],
    ["Pohnpei", 660], ["Port_Moresby", 600], ["Rarotonga", -600], ["Saipan", 600], ["Tahiti", -600], ["Tarawa", 720], ["Tongatapu", 780],
    ["Wake", 720], ["Wallis", 720]
  ],
  Indian: [
    ["Antananarivo", 180], ["Chagos", 360], ["Christmas", 420], ["Cocos", 390], ["Comoro", 180], ["Kerguelen", 300], ["Mahe", 240],
    ["Maldives", 300], ["Mauritius", 240], ["Mayotte", 180], ["Reunion", 240]
  ],
  Atlantic: [
    ["Azores", -60], ["Bermuda", -240], ["Canary", 0], ["Cape_Verde", -60], ["Faroe", 0], ["Madeira", 0], ["Reykjavik", 0], ["South_Georgia", -120],
    ["St_Helena", 0], ["Stanley", -180]
  ],
}

export function timezoneOffset(continent: string, region: string): number | undefined {
  return TIMEZONES[continent]?.find((z) => z[0] === region)?.[1]
}
