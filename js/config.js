// Static configuration: categories, flow types, built-in keyword rules.
// Everything here is plain data so it is easy to tweak for your own spending.

export const APP_VERSION = '1.8.0';

// Display currency / locale for all amounts (locale undefined = browser default).
export const CURRENCY = 'USD';
export const LOCALE = undefined;

export const CATEGORIES = [
  'Housing', 'Groceries', 'Dining', 'Transportation', 'Utilities', 'Shopping',
  'Travel', 'Subscriptions', 'Healthcare', 'Entertainment', 'Kids', 'Personal', 'Pets',
  'Insurance', 'Fees & Interest', 'Cash & ATM', 'Other',
];

// Categories treated as essentials on the Insights tab; everything else is
// discretionary. Move names in or out to match how you think about your budget.
export const ESSENTIALS = ['Housing', 'Groceries', 'Utilities', 'Transportation', 'Healthcare', 'Insurance', 'Kids'];

// Flow types. Only `expense` and `refund` count toward spending totals.
export const FLOWS = {
  expense:  { label: 'Expense',       counted: true  },
  refund:   { label: 'Refund',        counted: true  },
  income:   { label: 'Income',        counted: false },
  payment:  { label: 'Card payment',  counted: false },
  transfer: { label: 'Transfer',      counted: false },
  reimbursable: { label: 'Reimbursable', counted: false },
  investment: { label: 'Investment',  counted: false },
};
export const isCounted = (t) => t.flowType === 'expense' || t.flowType === 'refund';

// Built-in merchant keywords (matched case-insensitively against the raw
// description, on letter boundaries). Custom rules saved in the app always win
// over these. When several categories match, the longest keyword wins, so
// "UBER EATS" (Dining) beats "UBER" (Transportation).
export const BUILTIN_RULES = {
  Housing: [
    'RENT', 'MORTGAGE', 'HOA', 'PROPERTY MGMT', 'PROPERTY MANAGEMENT', 'APARTMENTS', 'LEASING',
    'HOME DEPOT', 'LOWES', "LOWE'S", 'MENARDS', 'ACE HARDWARE', 'IKEA', 'WAYFAIR', 'PROPERTY TAX',
  ],
  Groceries: [
    'KROGER', 'SAFEWAY', 'WHOLE FOODS', 'WHOLEFDS', 'TRADER JOE', 'ALDI', 'PUBLIX', 'WEGMANS',
    'H-E-B', 'HEB', 'MEIJER', 'FOOD LION', 'GIANT EAGLE', 'STOP & SHOP', 'SPROUTS', 'COSTCO WHSE',
    'COSTCO', 'SAMS CLUB', "SAM'S CLUB", 'SAMSCLUB', 'INSTACART', 'FRESH MARKET', 'HARRIS TEETER',
    'ALBERTSONS', 'VONS', 'RALPHS', 'WINCO', 'HY-VEE', 'HYVEE', 'FRESH THYME', 'PAYLESS', 'SCHNUCKS',
    'AMAZON FRESH', 'GROCERY', 'SUPERMARKET', 'FOOD MART', 'MARKET BASKET', 'SHOPRITE', 'PIGGLY WIGGLY',
    'INDIA BAZAAR', 'PATEL BROTHERS', 'ASIAN MARKET', 'FARMERS MARKET', 'BUTCHER',
  ],
  Dining: [
    'RESTAURANT', 'CAFE', 'COFFEE', 'STARBUCKS', 'DUNKIN', 'MCDONALD', 'CHIPOTLE', 'PANERA',
    'SUBWAY', 'TACO BELL', 'WENDYS', "WENDY'S", 'BURGER KING', 'CHICK-FIL-A', 'KFC', 'POPEYES',
    'DOMINO', 'PIZZA', 'PAPA JOHN', 'DOORDASH', 'GRUBHUB', 'UBER EATS', 'UBER *EATS', 'UBEREATS',
    'POSTMATES', 'SEAMLESS', 'TST*', 'GRILL', 'BISTRO', 'DINER', 'BAKERY', 'SUSHI', 'TAQUERIA',
    'STEAKHOUSE', 'KITCHEN', 'BREWING', 'BREWERY', 'TAVERN', 'PUB ', 'BAR & GRILL', 'FIVE GUYS',
    'SHAKE SHACK', 'IN-N-OUT', 'PANDA EXPRESS', 'OLIVE GARDEN', 'CHILIS', "CHILI'S", 'APPLEBEE',
    'IHOP', 'WAFFLE HOUSE', 'DAIRY QUEEN', 'JIMMY JOHN', 'JERSEY MIKE', 'SWEETGREEN', 'NOODLES',
    'BBQ', 'RAMEN', 'THAI', 'BOBA', 'DONUT', 'ICE CREAM', 'ARBYS', 'SONIC DRIVE', 'CULVERS',
    'HOT DOG', 'HOT DOGS', 'WINGSTOP', 'BUFFALO WILD', 'TEXAS ROADHOUSE', 'CRACKER BARREL', 'DENNYS', 'EATERY', 'DELI',
  ],
  Transportation: [
    'UBER', 'LYFT', 'SHELL', 'EXXON', 'CHEVRON', 'MOBIL', 'SUNOCO', 'MARATHON', 'SPEEDWAY',
    'VALERO', 'CITGO', 'PHILLIPS 66', 'CONOCO', 'CIRCLE K', 'WAWA', 'SHEETZ', 'CASEYS', "CASEY'S",
    'QUIKTRIP', 'RACETRAC', 'PILOT', 'LOVES TRAVEL', 'BP#', 'BP ', 'COSTCO GAS', 'SAMS FUEL',
    'KROGER FUEL', 'MEIJER GAS', 'FUEL', 'GAS STATION', 'PARKING', 'PARKMOBILE', 'SPOTHERO',
    'TOLL', 'E-ZPASS', 'EZPASS', 'IPASS', 'METRO', 'TRANSIT', 'MTA', 'BART', 'CLIPPER', 'VENTRA',
    'AMTRAK', 'JIFFY LUBE', 'VALVOLINE', 'AUTOZONE', 'OREILLY AUTO', "O'REILLY", 'ADVANCE AUTO',
    'NAPA AUTO', 'DISCOUNT TIRE', 'FIRESTONE', 'GOODYEAR', 'PEP BOYS', 'CAR WASH', 'BMV', 'DMV',
    'AUTO REPAIR', 'TESLA SUPERCHARGER', 'CHARGEPOINT', 'ELECTRIFY AMERICA', 'EVGO', 'LIME', 'BIRD',
  ],
  Utilities: [
    'ELECTRIC', 'ENERGY', 'POWER & LIGHT', 'DUKE ENERGY', 'PG&E', 'CON ED', 'CONED', 'COMED',
    'DOMINION', 'XCEL', 'NIPSCO', 'CENTERPOINT', 'NATIONAL GRID', 'WATER', 'SEWER', 'UTILITIES',
    'UTILITY', 'WASTE MANAGEMENT', 'REPUBLIC SERVICES', 'TRASH', 'COMCAST', 'XFINITY', 'SPECTRUM',
    'AT&T', 'ATT*', 'VERIZON', 'VZWRLSS', 'T-MOBILE', 'TMOBILE', 'SPRINT', 'MINT MOBILE',
    'GOOGLE FI', 'VISIBLE', 'CRICKET', 'COX COMM', 'FRONTIER COMM', 'CENTURYLINK', 'OPTIMUM',
    'METRONET', 'STARLINK', 'GAS COMPANY', 'NATURAL GAS', 'PROPANE',
  ],
  Shopping: [
    'AMAZON', 'AMZN', 'WALMART', 'WAL-MART', 'WM SUPERCENTER', 'TARGET', 'BEST BUY', 'BESTBUY',
    'APPLE STORE', 'APPLE.COM/US', 'EBAY', 'ETSY', 'MACYS', "MACY'S", 'NORDSTROM', 'KOHLS', "KOHL'S",
    'TJ MAXX', 'TJMAXX', 'MARSHALLS', 'ROSS STORES', 'OLD NAVY', 'GAP ', 'H&M', 'ZARA', 'UNIQLO',
    'NIKE', 'ADIDAS', 'REI ', 'REI.COM', 'DICKS SPORTING', "DICK'S", 'MICHAELS',
    'HOBBY LOBBY', 'JOANN', 'DOLLAR TREE', 'DOLLAR GENERAL', 'FIVE BELOW', 'BIG LOTS', 'STAPLES',
    'OFFICE DEPOT', 'BARNES & NOBLE', 'ALIEXPRESS', 'TEMU', 'SHEIN',
    'NEWEGG', 'B&H PHOTO', 'MICRO CENTER', 'COSTCO.COM', 'SHOP.APP', 'SHOPIFY',
    'LULULEMON', 'PATAGONIA', 'CRATE & BARREL', 'POTTERY BARN', 'WILLIAMS-SONOMA', 'BED BATH',
  ],
  Travel: [
    'AIRLINE', 'AIRLINES', 'AIR LINES', 'DELTA AIR', 'UNITED AIR', 'AMERICAN AIR', 'SOUTHWEST',
    'JETBLUE', 'ALASKA AIR', 'SPIRIT AIR', 'FRONTIER AIR', 'ALLEGIANT', 'LUFTHANSA', 'EMIRATES',
    'BRITISH AIRWAYS', 'AIR CANADA', 'HOTEL', 'MARRIOTT', 'HILTON', 'HYATT', 'HOLIDAY INN',
    'HAMPTON INN', 'IHG', 'WYNDHAM', 'BEST WESTERN', 'MOTEL', 'RESORT', 'AIRBNB', 'VRBO',
    'EXPEDIA', 'BOOKING.COM', 'PRICELINE', 'HOTELS.COM', 'KAYAK', 'TRAVELOCITY', 'HERTZ', 'AVIS',
    'ENTERPRISE RENT', 'BUDGET RENT', 'NATIONAL CAR', 'TURO', 'CRUISE', 'TSA', 'GLOBAL ENTRY',
    'AIRPORT', 'INFLIGHT', 'GOGOAIR', 'TRAVEL', 'NATIONAL PARK', 'RECREATION.GOV', 'KOA',
  ],
  Subscriptions: [
    'NETFLIX', 'SPOTIFY', 'HULU', 'DISNEY PLUS', 'DISNEY+', 'DISNEYPLUS', 'HBO', 'MAX.COM',
    'PARAMOUNT+', 'PEACOCK', 'APPLE.COM/BILL', 'ITUNES', 'ICLOUD', 'YOUTUBE', 'GOOGLE *', 'GOOGLE ONE',
    'GOOGLE STORAGE', 'AMAZON PRIME', 'PRIME VIDEO', 'AMZN PRIME', 'AUDIBLE', 'KINDLE', 'DROPBOX',
    'MICROSOFT', 'MSFT', 'ADOBE', 'GITHUB', 'OPENAI', 'CHATGPT', 'ANTHROPIC', 'CLAUDE.AI', 'NOTION',
    '1PASSWORD', 'LASTPASS', 'NYTIMES', 'NEW YORK TIMES', 'WSJ', 'WASHINGTON POST', 'SUBSTACK',
    'PATREON', 'SIRIUS', 'PANDORA', 'STRAVA', 'PELOTON', 'DUOLINGO', 'HEADSPACE', 'CALM.COM',
    'SUBSCRIPTION', 'MEMBERSHIP',
    'CRUNCHYROLL', 'TWITCH', 'NINTENDO', 'PLAYSTATION', 'XBOX', 'ZOOM.US', 'CANVA', 'LINKEDIN',
  ],
  Healthcare: [
    'PHARMACY', 'CVS', 'WALGREENS', 'RITE AID', 'HOSPITAL', 'CLINIC', 'MEDICAL', 'HEALTH',
    'DENTAL', 'DENTIST', 'DENTISTRY', 'ORTHODONTIST', 'ORTHODONTICS', 'VISION', 'OPTOMETRY', 'OPTOMETRIST', 'EYE CARE', 'URGENT CARE', 'LABCORP',
    'QUEST DIAG', 'PHYSICIAN', 'DOCTOR', 'DERMATOLOGY', 'DERMATOLOGIST', 'PEDIATRIC', 'PEDIATRICS', 'PEDIATRICIAN', 'THERAPY',
    'CHIROPRACTIC', 'CHIROPRACTOR',
    'KAISER', 'MYCHART', 'GOODRX', 'LENSCRAFTERS',
    'WARBY PARKER', 'ZOCDOC', 'ONE MEDICAL', 'MINUTECLINIC',
  ],
  Entertainment: [
    'CINEMA', 'THEATRE', 'THEATER', 'AMC ', 'REGAL', 'CINEMARK', 'FANDANGO', 'TICKETMASTER',
    'STUBHUB', 'SEATGEEK', 'EVENTBRITE', 'LIVE NATION', 'STEAM', 'STEAMGAMES', 'EPIC GAMES',
    'BOWLING', 'GOLF', 'MUSEUM', 'ZOO', 'AQUARIUM', 'CONCERT', 'TOPGOLF', 'DAVE & BUSTER',
    'ARCADE', 'SKI ', 'STADIUM', 'ESCAPE ROOM', 'TRAMPOLINE', 'BOOKSTORE', 'LIQUOR', 'WINE & SPIRITS',
    'TOTAL WINE',
  ],
  // Children: childcare, school, activities, toys and kids' clothing.
  Kids: [
    'DAYCARE', 'DAY CARE', 'CHILDCARE', 'CHILD CARE', 'PRESCHOOL', 'PRE-SCHOOL', 'MONTESSORI',
    'KINDERCARE', 'BRIGHT HORIZONS', 'PRIMROSE', 'GODDARD', 'LEARNING CENTER', 'BRIGHTWHEEL',
    'PROCARE', 'NANNY', 'BABYSIT', 'CARE.COM', 'SCHOOL', 'SCHOOLS', 'TUITION', 'MYSCHOOLBUCKS',
    'SCHOOLCAFE', 'SCHOOL LUNCH', 'LUNCH MONEY', 'PTA', 'SCHOLASTIC', 'KUMON', 'MATHNASIUM',
    'SYLVAN', 'TUTOR', 'TUTORING', 'SUMMER CAMP', 'DAY CAMP', 'YOUTH', 'LITTLE LEAGUE',
    'GYMNASTICS', 'DANCE ACADEMY', 'DANCE STUDIO', 'SWIM SCHOOL', 'SWIM LESSON', 'SWIM LESSONS',
    'GOLDFISH SWIM', 'MUSIC LESSON', 'MUSIC LESSONS', 'MARTIAL ARTS', 'KARATE', 'TAEKWONDO',
    'TOY', 'TOYS', 'LEGO', 'BUILD-A-BEAR', 'CARTERS', "CARTER'S", 'OSHKOSH', 'CHILDRENS PLACE',
    "CHILDREN'S PLACE", 'GYMBOREE', 'JANIE AND JACK', 'BABY', 'BABIES', 'DIAPER', 'DIAPERS',
    'KIDS', 'KIDZ', 'CHUCK E CHEESE',
  ],
  // Personal care and fitness for the adults.
  Personal: [
    'SALON', 'BARBER', 'BARBERSHOP', 'HAIRCUT', 'HAIR', 'GREAT CLIPS', 'SUPERCUTS', 'SPORT CLIPS',
    'FANTASTIC SAMS', 'SPA', 'MASSAGE', 'MASSAGE THERAPY', 'MASSAGE ENVY', 'NAIL', 'NAILS',
    'MANICURE', 'PEDICURE', 'WAXING', 'EUROPEAN WAX', 'LASH', 'LASHES', 'BROW', 'BROWS', 'TATTOO',
    'TANNING', 'SEPHORA', 'ULTA', 'BATH & BODY', 'SALLY BEAUTY', 'BEAUTY', 'COSMETIC', 'COSMETICS',
    'SKINCARE', 'SKIN CARE', 'GLOSSIER', 'DRY CLEAN', 'DRY CLEANERS', 'DRY CLEANING', 'CLEANERS',
    'LAUNDRY', 'LAUNDROMAT', 'TAILOR', 'ALTERATIONS', 'GYM', 'FITNESS', 'PLANET FITNESS',
    'ANYTIME FITNESS', 'LA FITNESS', 'LIFE TIME', 'LIFETIME FITNESS', 'YMCA', 'ORANGETHEORY',
    'CROSSFIT', 'EQUINOX', 'YOGA', 'PILATES', 'BARRE',
  ],
  // Pets: stores, vets, grooming, boarding and pet insurance.
  Pets: [
    'PET', 'PETS', 'PETSMART', 'PETCO', 'CHEWY', 'PET SUPPLIES', 'PET SUPPLIES PLUS', 'PETLAND',
    'BARKBOX', 'VET', 'VETS', 'VETERINARY', 'VETERINARIAN', 'VET CLINIC', 'VET HOSPITAL', 'PET HOSPITAL', 'ANIMAL HOSPITAL',
    'ANIMAL CLINIC', 'ANIMAL CARE', 'BANFIELD', 'VCA ANIMAL', 'GROOMING', 'GROOMER', 'KENNEL',
    'KENNELS', 'DOG', 'DOGS', 'DOGGY', 'PUPPY', 'CANINE', 'FELINE', 'PAWS', 'ROVER.COM',
    'PET INSURANCE', 'TRUPANION', 'HEALTHY PAWS', 'HUMANE SOCIETY', 'ANIMAL SHELTER',
  ],
  Insurance: [
    'INSURANCE', 'GEICO', 'STATE FARM', 'PROGRESSIVE', 'ALLSTATE', 'LIBERTY MUTUAL', 'USAA',
    'FARMERS INS', 'NATIONWIDE', 'TRAVELERS', 'LEMONADE', 'AETNA', 'CIGNA', 'ANTHEM',
    'BLUE CROSS', 'BCBS', 'UNITEDHEALTH', 'HUMANA', 'METLIFE', 'PRUDENTIAL', 'NORTHWESTERN MUTUAL',
  ],
  'Fees & Interest': [
    'INTEREST CHARGE', 'PURCHASE INTEREST', 'LATE FEE', 'ANNUAL FEE', 'ANNUAL MEMBERSHIP FEE',
    'OVERDRAFT', 'SERVICE CHARGE', 'SERVICE FEE', 'MAINTENANCE FEE', 'FOREIGN TRANSACTION',
    'ATM FEE', 'WIRE FEE', 'NSF FEE', 'FINANCE CHARGE', 'MONTHLY FEE',
  ],
  'Cash & ATM': ['ATM WITHDRAWAL', 'ATM W/D', 'ATM CASH', 'CASH WITHDRAWAL', 'CASH ADVANCE', 'NON-CHASE ATM'],
};

// Fallback: map an issuer-supplied category column (Chase, Amex, Capital One,
// Discover, Apple Card ...) onto ours when no keyword matched.
export const ISSUER_CATEGORY_MAP = [
  [/grocer|supermarket|wholesale club/i, 'Groceries'],
  [/restaurant|dining|food ?& ?drink|fast food|coffee|bars?\b/i, 'Dining'],
  [/gas|fuel|automotive|transport|parking|toll|rideshare|taxi/i, 'Transportation'],
  [/airfare|airline|lodging|hotel|travel|car rental|vacation/i, 'Travel'],
  [/pay television|digital goods|streaming|subscription/i, 'Subscriptions'],
  [/utilit|phone|cable|internet|telecom|wireless/i, 'Utilities'],
  [/health|medical|pharmac|drug|dental|wellness|hospital|doctor|physician|clinic|optic/i, 'Healthcare'],
  [/entertain|movies|music|recreation|sporting/i, 'Entertainment'],
  [/insurance/i, 'Insurance'],
  [/fee|interest|adjustment/i, 'Fees & Interest'],
  [/rent|mortgage|home/i, 'Housing'],
  [/subscription|streaming|digital/i, 'Subscriptions'],
  [/\bpets?\b|veterinar/i, 'Pets'],
  [/child|kids|daycare|babysit|toys?\b/i, 'Kids'],
  [/personal|beauty|salon|barber|\bspa\b|fitness|\bgym/i, 'Personal'],
  [/merchandise|shopping|department|clothing|apparel|shoe|electronics|retail|supplies|\bstores?\b/i, 'Shopping'],
];

// --- Money-movement detection -------------------------------------------
// A credit-card bill payment, seen from the card side (money arriving).
export const RX_PAYMENT_CARD_SIDE =
  /PAYMENT\s*-?\s*THANK|THANK YOU.{0,12}PAYMENT|AUTOPAY|AUTO[- ]?PAY|AUTOMATIC PAYMENT|ONLINE PAYMENT|PAYMENT RECEIVED|MOBILE PAYMENT|ELECTRONIC PAYMENT|INTERNET PAYMENT|ACH PAYMENT|PAYMENT FROM|DIRECTPAY|^PAYMENT\b|\bPYMT RECEIVED/i;

// The same payment seen from the bank side (money leaving to a card issuer).
export const RX_PAYMENT_BANK_SIDE = new RegExp(
  '(?:CHASE|AMEX|AMERICAN EXPRESS|CITI|CITIBANK|CAPITAL ONE|DISCOVER|BARCLAY|SYNCHRONY|SYNCB|' +
  'WELLS FARGO|WF|BANK OF AMERICA|BOFA|BK OF AMER|US BANK|USAA|APPLECARD|APPLE CARD|GSBANK|' +
  'COMENITY|TD BANK|PNC|ELAN|FNBO|BILT|PAYPAL CREDIT)' +
  '.{0,30}(?:CARD|CRD|CREDIT ?C|EPAY|E-PAY|AUTOPAY|AUTO ?PAY|PAYMENT|PYMT|PMT|ACH PMT|ONLINE PMT)' +
  '|CREDIT CARD (?:PAYMENT|PMT|PYMT)|CARD PAYMENT|CRCARDPMT|CC PAYMENT|CARDMEMBER SERV', 'i');

// Movement between your own accounts (never spending).
export const RX_TRANSFER =
  /\b(?:TRANSFER|XFER|XFR|TFR)\b|TO SAVINGS|FROM SAVINGS|TO CHECKING|FROM CHECKING|\bWIRE (?:OUT|IN|TRANSFER)|ACH (?:DEPOSIT|WITHDRAWAL) INTERNET/i;

// Money moved into (or back out of) investment and college-savings accounts.
// Checked before RX_TRANSFER, so "VANGUARD TRANSFER" counts as an investment.
export const RX_INVEST =
  /BROKERAGE|VANGUARD|FIDELITY|\bFID BKG|SCHWAB|ROBINHOOD|COINBASE|BETTERMENT|WEALTHFRONT|TREASURYDIRECT|E\*?TRADE|MERRILL|TIAA|T ?ROWE|ACORNS|M1 FINANCE|\bINVESTMENTS?\b|\bIRA\b|\bROTH\b|401 ?K|529 ?(?:PLAN|COLLEGE|SAV|DIRECT)|[A-Z]{2}529|(?:COLLEGE|EDUCATION) ?(?:SAVINGS|SAVE|CHOICE|ADVANTAGE|INVEST)|UGIFT/i;

export const RX_REFUND = /REFUND|RETURN|REVERSAL|REVERSED|CHARGEBACK|CREDIT ADJ|STATEMENT CREDIT|REBATE|PRICE ADJ/i;
// Incoming money that gets its own income category (checked on money-in rows only).
export const RX_CASHBACK = /CASHBACK|CASH BACK|CASH REWARD|REWARDS?\b|POINTS? REDEMPTION|REDEMPTION CREDIT/i;
export const RX_DIVIDEND = /DIVIDEND|\bDIV\b|INTEREST (?:PAID|PAYMENT|EARNED|CREDIT)|\bINT (?:PAID|EARNED|PAYMENT)|CAPITAL GAIN/i;
// Employer paying back work expenses (travel, supplies ...).
export const RX_REIMBURSE = /REIMB|EXPENSE REPORT|EXP RPT|EXPENSE PAYMENT|CONCUR|EXPENSIFY|TRAVEL ADVANCE/i;
export const RX_INCOME = /PAYROLL|DIRECT DEP|DIR DEP|SALARY|PAYCHECK|INTEREST PAID|INTEREST PAYMENT|DIVIDEND|TAX REF|IRS TREAS|DEPOSIT|SOCIAL SECURITY|UNEMPLOYMENT/i;
// Loose hint used only when pairing equal-and-opposite rows across accounts.
export const RX_MOVEMENT_HINT = /PAYMENT|PYMT|PMT|TRANSFER|XFER|AUTOPAY|EPAY|E-PAY|ACH|ONLINE|WITHDRAWAL|DEPOSIT/i;
export const RX_BANK_HINT = /PAYROLL|DIRECT DEP|\bATM\b|\bCHECK ?#?\d+|ACH (?:DEBIT|CREDIT)|DEBIT CARD|POS (?:DEBIT|PURCHASE)|CHECKCARD|OVERDRAFT|ZELLE/i;

/**
 * Display names for well-known merchants, so "AMAZON MKTPL*5A1A394D1",
 * "Amazon.com*B55JX47Y1" and "AMZN Mktp" all group as "Amazon". Tested in
 * order against the upper-cased description; the first match wins, so put the
 * specific name (Amazon Prime) above the general one (Amazon). Your own rules
 * with a merchant name win over this list.
 */
export const MERCHANT_ALIASES = [
  // Card payments, rewards and money movement
  [/CHASE CREDIT CRD ?RWRD|CHASE.*RWRD RDM/, 'Chase Rewards'],
  [/CHASE CREDIT CRD ?AUTOPAY|CHASE CARD.*PAYMENT/, 'Chase Card Payment'],
  [/CITICARDS CASH REWARD/, 'Citi Cash Rewards'],
  [/CITI (?:AUTOPAY|CARD ONLINE)/, 'Citi Card Payment'],
  [/DISCOVER CAP ?ONE ?CRCARDPMT/, 'Discover Card Payment'],
  [/CAPITAL ONE CARD REWARDS/, 'Capital One Rewards'],
  [/CAP(?:ITAL)? ONE ?(?:CRCARDPMT|AUTOPAY|ONLINE PMT|MOBILE PMT)/, 'Capital One Card Payment'],
  [/CAPITAL ONE TRANSFER/, 'Capital One Transfer'],
  [/DISCOVER CASH ?AWARD/, 'Discover Cashback'],
  [/DISCOVER E-PAYMENT|DIRECTPAY FULL BALANCE/, 'Discover Card Payment'],
  [/AMEX EPAYMENT/, 'Amex Card Payment'],
  [/VANGUARD/, 'Vanguard'],
  [/FID BKG SVC|FIDELITY/, 'Fidelity'],
  [/COINBASE/, 'Coinbase'],
  [/VENMO/, 'Venmo'],
  [/IRS TREAS/, 'IRS Tax Refund'],
  [/HONDA PMT/, 'Honda Financial'],
  [/BLUEBIRD/, 'Bluebird'],
  // Amazon family
  [/REDEEM CASH ?BACK/, 'Cash Back Redemption'],
  [/AMAZON PRIME|PRIME VIDEO/, 'Amazon Prime'],
  [/AMZN DIGITAL|AMAZON DIGITAL|KINDLE/, 'Amazon Digital'],
  [/AMZ\*WOOT|\bWOOT\b/, 'Woot'],
  [/AMAZON|AMZN/, 'Amazon'],
  // Warehouse, grocery, general stores
  [/SAM'?S ?CLUB.*\bGAS\b/, "Sam's Club Gas"],
  [/SAM'?S ?CLUB|SAMS STORE|SAMS\.COM/, "Sam's Club"],
  [/COSTCO GAS/, 'Costco Gas'],
  [/COSTCO/, 'Costco'],
  [/WAL-?MART|WM SUPERCENTER/, 'Walmart'],
  [/\bTARGET\b/, 'Target'],
  [/\bALDI\b/, 'Aldi'],
  [/HY-?VEE/, 'Hy-Vee'],
  [/TRADER JOE/, "Trader Joe's"],
  [/WHOLE ?FOODS|\bWHOLEFDS\b/, 'Whole Foods'],
  [/\bKROGER\b/, 'Kroger'],
  [/\bMEIJER\b/, 'Meijer'],
  [/WALGREENS/, 'Walgreens'],
  [/\bCVS\b/, 'CVS'],
  [/DOLLAR ?TREE/, 'Dollar Tree'],
  [/FIVE BELOW/, 'Five Below'],
  // Home, hardware, auto
  [/LOWE'?S\b/, "Lowe's"],
  [/HOME DEPOT/, 'Home Depot'],
  [/MENARDS/, 'Menards'],
  [/HARBOR FREIGHT/, 'Harbor Freight'],
  [/\bIKEA\b/, 'IKEA'],
  [/HOMEGOODS/, 'HomeGoods'],
  [/BED BATH|BEYOND, INC/, 'Bed Bath & Beyond'],
  [/AUTOZONE/, 'AutoZone'],
  [/O'?REILLY/, "O'Reilly Auto Parts"],
  // Clothing, hobby, electronics, pets
  [/BEST ?BUY/, 'Best Buy'],
  [/KOHL'?S/, "Kohl's"],
  [/OLD ?NAVY/, 'Old Navy'],
  [/T ?J ?MAXX/, 'TJ Maxx'],
  [/HOBBY-? ?LOBBY/, 'Hobby Lobby'],
  [/MICHAELS/, 'Michaels'],
  [/DICK'?S ?SPORTING/, "Dick's Sporting Goods"],
  [/SKECHERS/, 'Skechers'],
  [/BROOKS SPORTS/, 'Brooks'],
  [/PATAGONIA/, 'Patagonia'],
  [/\bULTA\b/, 'Ulta'],
  [/PETSMART/, 'PetSmart'],
  [/\bPETCO\b/, 'Petco'],
  [/ZENNI/, 'Zenni Optical'],
  [/GARMIN/, 'Garmin'],
  [/LOGITECH/, 'Logitech'],
  [/NINTENDO/, 'Nintendo'],
  [/STEAMGAMES|STEAM PURCHASE/, 'Steam'],
  [/POKEMON ?CENT/, 'Pokemon Center'],
  [/ALIEXPRESS|ALIPAY/, 'AliExpress'],
  [/\bTEMU\b/, 'Temu'],
  [/GROUPON/, 'Groupon'],
  [/SHUTTERFLY/, 'Shutterfly'],
  [/SCHOLASTIC/, 'Scholastic Book Fairs'],
  [/JOSTENS/, 'Jostens'],
  // Eating out
  [/CHIPOTLE/, 'Chipotle'],
  [/PANERA/, 'Panera Bread'],
  [/OLIVE GARDEN/, 'Olive Garden'],
  [/TACO BELL/, 'Taco Bell'],
  [/PAPA JOHN/, "Papa John's"],
  [/NOODLES (?:AND|&) CO/, 'Noodles & Company'],
  [/CULVER'?S/, "Culver's"],
  [/COLD ?STONE/, 'Cold Stone Creamery'],
  [/SCOOTER'?S COFFEE/, "Scooter's Coffee"],
  [/STARBUCKS/, 'Starbucks'],
  [/MCDONALD/, "McDonald's"],
  [/DOORDASH/, 'DoorDash'],
  // Fuel and charging
  [/CASEY'?S/, "Casey's"],
  [/KWIK (?:STAR|TRIP)/, 'Kwik Star'],
  [/MAVERIK/, 'Maverik'],
  [/PHILLIPS 66/, 'Phillips 66'],
  [/CHARGEPOINT/, 'ChargePoint'],
  [/EV CONNECT/, 'EV Connect'],
  [/RED E CHARGING/, 'Red E Charging'],
  // Subscriptions, phone, software
  [/NETFLIX/, 'Netflix'],
  [/YOUTUBE ?PREMI/, 'YouTube Premium'],
  [/GOOGLE ?\*? ?FI\b/, 'Google Fi'],
  [/GOOGLE ONE/, 'Google One'],
  [/GOOGLE STORE/, 'Google Store'],
  [/ANTHROPIC|CLAUDE\.AI/, 'Anthropic (Claude)'],
  [/OPENAI|CHATGPT/, 'OpenAI'],
  [/BITWARDEN/, 'Bitwarden'],
  [/T-? ?MOBILE/, 'T-Mobile'],
  [/US MOBILE/, 'US Mobile'],
  [/\bSTARZ\b/, 'Starz'],
  [/\bBBC\b/, 'BBC'],
  [/SPOTIFY/, 'Spotify'],
  [/WIKIPEDIA|WIKIMED/, 'Wikipedia'],
  [/FREETAXUSA/, 'FreeTaxUSA'],
  // Travel, services
  [/\bLYFT\b/, 'Lyft'],
  [/\bUBER\b/, 'Uber'],
  [/SMARTRIP/, 'SmarTrip'],
  [/HAMPTON INN/, 'Hampton Inn'],
  [/HOLIDAY INN/, 'Holiday Inn'],
  [/^HILTON\b/, 'Hilton'],
  [/\bUSPS\b/, 'USPS'],
  [/GREAT CLIPS/, 'Great Clips'],
  [/CINEMARK/, 'Cinemark'],
  [/PROGRESSIVE/, 'Progressive Insurance'],
];
