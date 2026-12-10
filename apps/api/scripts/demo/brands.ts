import type { BrandKit } from "./content";

/**
 * The client brands in the demo. Every business, person, address and domain
 * is made up; domains use the reserved `.example` TLD and phone numbers the
 * fictional 555-01xx range.
 */

const coffeeProse = {
  paragraphs: [
    "We buy most of our green coffee from the same eleven farms every year, so we can plan roasts months ahead and pay for quality before the harvest is in.",
    "Small changes add up. Grind a touch finer, pour a little slower and the cup goes from flat to sweet without changing the beans at all.",
    "Every batch is cupped the morning after it is roasted. If it doesn't taste the way the label says, it doesn't leave the roastery.",
    "Our baristas taste the menu together every Monday before the doors open, and the notes they write end up on the bags you buy.",
    "Fresh coffee is at its best between four days and four weeks after roasting. That's why every bag is stamped with its roast date.",
    "A good grinder matters, but water matters more: soft, filtered water lets the fruit come through, hard water flattens it.",
    "Subscriptions let us roast to order, which means less waste for us and fresher coffee in your letterbox.",
    "We pay every farm partner at least 40% over the commodity price, and we publish what we paid on each origin page."
  ],
  headings: ["Start with the water", "What we look for", "Getting the grind right", "From farm to roastery", "On the café bar", "What changes next season"],
  bullets: ["Use 15 g of coffee for 250 g of water", "Rinse the paper filter first", "Grind just before you brew", "Bloom for 30 seconds", "Keep beans in an airtight jar", "Taste, adjust, taste again", "Buy smaller bags more often", "Clean your grinder monthly"],
  quotes: [
    "The best cup is the one you make again tomorrow without thinking about it.",
    "We changed one thing at a time until the coffee tasted like the farm.",
    "Regulars notice everything. That's the point.",
    "Freshness isn't a feature. It's the whole product."
  ]
};

export const cedarMain: BrandKit = {
  workspace: "cedar-house",
  site: "main",
  name: "Cedar House Coffee",
  domain: "cedarhouse.example",
  palette: ["#5b3a29", "#c08b5c", "#efe2cc"],
  seed: 1101,
  description: "Cedar House roasts small-lot coffee and runs two neighbourhood cafés. Order fresh beans, start a subscription or find us on Mill Street.",
  twitter: "@cedarhousecoffee",
  locale: "en_US",
  analytics: { provider: "plausible", id: "cedarhouse.example", consent: false },
  orderPrefix: "CH",
  authors: [
    { name: "Hannah Reid", role: "Head of Coffee", bio: "Hannah has bought every green coffee lot since the first roaster went in. She cups each lot before it reaches the menu and writes most of our origin notes." },
    { name: "Daniel Okoye", role: "Head Roaster", bio: "Daniel runs the roastery floor and the Thursday production roast. Before Cedar House he spent six years roasting for a cooperative in Kigali." },
    { name: "Lena Fischer", role: "Café Manager", bio: "Lena looks after both cafés, the barista team and the weekend workshops. Ask her about oat milk ratios at your own risk." },
    { name: "Marco Bellini", role: "Wholesale Lead", bio: "Marco works with the cafés and offices we supply, from first tasting to training their teams on the bar." }
  ],
  categories: [
    { name: "Brewing guides", description: "Step-by-step guides for better coffee at home, whatever you brew with." },
    { name: "Origins", description: "The farms, cooperatives and people who grow the coffee we roast." },
    { name: "Roastery notes", description: "What's happening on the roastery floor: new lots, profiles and packaging." },
    { name: "Cafés & events", description: "News from our cafés, workshops and tastings." }
  ],
  articles: [
    { title: "How to dial in a pour-over in five cups", excerpt: "Five brews, one variable at a time. By the fifth cup you'll know exactly what your grinder and kettle are doing.", category: 0, tags: "brewing, pour-over, guides", featured: true },
    { title: "Meet the farmers behind our Huila lot", excerpt: "Three families in southern Colombia grow the Pink Bourbon on our shelves this season. Here's how we met them.", category: 1, tags: "origins, colombia, huila" },
    { title: "Why we roast lighter in summer", excerpt: "Warm days, brighter cups. We nudge our filter profiles lighter from June so the fruit comes through over ice.", category: 2, tags: "roasting, seasonal" },
    { title: "Our second café opens on Mill Street", excerpt: "After two years of looking, we found a corner with morning light and room for a proper brew bar. Doors open on the 14th.", category: 3, tags: "cafés, news", featured: true },
    { title: "A beginner's guide to coffee subscriptions", excerpt: "How often, how much and which beans: everything to decide before your first box arrives.", category: 0, tags: "subscriptions, guides" },
    { title: "Water matters more than your grinder", excerpt: "Before you spend money on gear, try changing your water. A jug filter can do more than a new burr set.", category: 0, tags: "brewing, water" },
    { title: "Cupping notes: three washed Ethiopians side by side", excerpt: "Konga, Hambela and Guji on one table. Same process, three very different cups.", category: 1, tags: "origins, ethiopia, cupping" },
    { title: "Inside a roast day", excerpt: "From the first warm-up batch at 6 am to the last bag sealed at four: a Thursday at the roastery.", category: 2, tags: "roastery, behind the scenes" },
    { title: "Latte art workshop, every first Saturday", excerpt: "Two hours, unlimited milk, one patient trainer. Bring a friend and leave pouring hearts.", category: 3, tags: "workshops, events" },
    { title: "Storing beans: the jar, the bag or the freezer?", excerpt: "We tested all three for six weeks. The answer depends on how fast you drink.", category: 0, tags: "storage, guides" },
    { title: "What 'natural process' actually means", excerpt: "Drying coffee in the cherry gives those jammy, fruity cups. It's also much harder to get right.", category: 1, tags: "processing, origins" },
    { title: "We switched to compostable bags", excerpt: "It took a year and three suppliers. Here's what changed, and what still goes in the bin.", category: 2, tags: "packaging, sustainability" },
    { title: "Cold brew without the bitterness", excerpt: "A coarser grind, a cooler fridge and a shorter steep than you think.", category: 0, tags: "cold brew, guides" },
    { title: "The story of our house blend, Ember", excerpt: "Ember started as a staff-only espresso. Seven versions later it's the coffee most of you buy.", category: 2, tags: "blends, espresso" },
    { title: "How our baristas prepared for the regional championships", excerpt: "Eight weeks of early mornings, forty kilos of milk and a signature drink built around cascara.", category: 3, tags: "competition, team" },
    { title: "Decaf that tastes like coffee", excerpt: "Our Swiss Water decaf comes from the same farm as one of our best regular lots. That's not an accident.", category: 1, tags: "decaf, origins" }
  ],
  prose: coffeeProse,
  faqs: [
    ["orders", "When will my order ship?", "We roast on Mondays and Thursdays and ship within **one working day** of roasting. You'll get a tracking link as soon as your parcel leaves."],
    ["orders", "Can I change my grind after ordering?", "Yes, if we haven't roasted it yet. Reply to your order email or [contact us](/contact) and we'll update it."],
    ["shipping", "How much is shipping?", "Shipping is $6 within the US and free on orders over $50."],
    ["shipping", "Do you ship internationally?", "Not yet. We're working on Canada first."],
    ["returns", "What if I don't like the coffee?", "Tell us within 30 days and we'll send a different coffee or refund you. No need to send the bag back."],
    ["products", "Whole bean or ground?", "Whole bean keeps its flavour longer. If you don't have a grinder, choose your brewer at checkout and we'll grind to match."],
    ["products", "How fresh is the coffee?", "Every bag is stamped with its roast date and ships within a day of roasting."],
    ["account", "How do I pause my subscription?", "Sign in, open **Subscriptions** and choose *Pause*. You can skip one delivery or pause for up to three months."],
    ["account", "I forgot my password", "Use *Forgot password* on the sign-in page. The reset link lasts one hour."],
    ["general", "Do you supply cafés and offices?", "Yes. Our wholesale team supplies cafés, restaurants and offices, and trains their staff. [Get in touch](/wholesale)."],
    ["general", "Are your cafés dog-friendly?", "Both cafés welcome dogs, and the Mill Street café keeps a water bowl by the door."]
  ],
  testimonials: [
    ["Ruth Calder", "Subscriber since 2024", "The subscription is the best thing that comes through my letterbox. Every bag tastes like it was roasted yesterday, because it was.", 5],
    ["Oyelaran Bakery", "Wholesale partner, Oyelaran Bakery", "Cedar House trained our whole team in a week. Our coffee sales doubled by the end of the month.", 5],
    ["Jonas Eklund", "Home brewer", "Their pour-over guide finally fixed my sour cups. Grind finer, pour slower. Who knew.", 5],
    ["Pia Moreau", "Regular, Mill Street café", "My favourite place to work in the morning. Good light, great flat whites, nobody rushes you.", 4],
    ["Theo Varga", "Office manager, Northgate Co-working", "Reliable deliveries and they actually pick up the phone.", 5],
    ["Sienna Brennan", "Gift subscription recipient", "Got three months as a birthday present and immediately signed up for a year.", 4]
  ],
  shop: {
    categories: [
      { name: "Single origins", description: "Seasonal coffees from single farms and cooperatives, roasted for filter and espresso." },
      { name: "Blends", description: "Our year-round blends, built for milk drinks and consistent espresso." },
      { name: "Subscriptions", description: "Fresh coffee on your schedule. Pause, skip or change any time." },
      { name: "Brewing gear", description: "The kit we use on our own brew bar." },
      { name: "Gifts", description: "Gift boxes, vouchers and the famous enamel mug." }
    ],
    products: [
      { title: "Huila Pink Bourbon, 250 g", category: 0, price: 19.5, short: "Red berries, hibiscus and a long brown-sugar finish from three family farms in Huila, Colombia.", tags: "filter, colombia, seasonal", weight: 280 },
      { title: "Yirgacheffe Konga, 250 g", category: 0, price: 18, short: "Jasmine, bergamot and lemon from the Konga cooperative. Our brightest filter coffee.", tags: "filter, ethiopia, washed", weight: 280 },
      { title: "Sidama Bensa Natural, 250 g", category: 0, price: 21, short: "Strawberry jam and dark chocolate. A natural-process coffee for people who like it bold.", tags: "filter, ethiopia, natural", weight: 280 },
      { title: "Cerrado Mineiro, 1 kg", category: 0, price: 52, short: "Hazelnut, cocoa and caramel. A forgiving everyday espresso from Minas Gerais, Brazil.", tags: "espresso, brazil", weight: 1050 },
      { title: "Ember House Blend, 250 g", category: 1, price: 15, short: "Our house espresso: milk chocolate, toffee and a little stone fruit. Made for flat whites.", tags: "espresso, blend, bestseller", weight: 280 },
      { title: "Ember House Blend, 1 kg", category: 1, price: 48, short: "The same Ember blend in a bigger bag, for households that get through a lot of coffee.", tags: "espresso, blend", weight: 1050 },
      { title: "Night Shift Espresso, 250 g", category: 1, price: 16.5, short: "A darker roast with molasses and roasted almond. Strong enough to cut through any milk.", tags: "espresso, dark roast", weight: 280 },
      { title: "Swiss Water Decaf, 250 g", category: 1, price: 17, short: "Decaffeinated with water only. Milk chocolate and red apple, no compromise.", tags: "decaf, espresso, filter", weight: 280 },
      { title: "Two-bag monthly subscription", category: 2, price: 32, short: "Two 250 g bags of our roaster's choice every month. Filter, espresso or one of each.", tags: "subscription, monthly", weight: 560 },
      { title: "Espresso lover's subscription", category: 2, price: 34, short: "A rotating espresso every two weeks, with notes on how we dial it in.", tags: "subscription, espresso", weight: 560 },
      { title: "Gift subscription, 3 months", category: 2, price: 90, short: "Three monthly deliveries with a handwritten card. Starts on the date you choose.", tags: "subscription, gift", weight: 840 },
      { title: "Ceramic pour-over dripper", category: 3, price: 36, short: "A stoneware dripper made for us in small batches. Holds heat, pours evenly.", tags: "brewing, pour-over, ceramic", weight: 620 },
      { title: "Hand grinder, steel burrs", category: 3, price: 129, compareAt: 149, short: "Consistent grind from espresso to cold brew, with 40 clicks of adjustment.", tags: "brewing, grinder", weight: 690 },
      { title: "Gooseneck kettle, 1 L", category: 3, price: 72, short: "Precise pouring and a built-in thermometer. Works on gas, electric and induction.", tags: "brewing, kettle", weight: 900 },
      { title: "Paper filters, pack of 100", category: 3, price: 8, short: "Unbleached cone filters that fit our dripper and most size-02 brewers.", tags: "brewing, filters", weight: 120, stock: 0 },
      { title: "Glass carafe, 600 ml", category: 3, price: 28, short: "Borosilicate glass with a cork collar. Serves two generous cups.", tags: "brewing, glass", weight: 450 },
      { title: "Cedar House enamel mug", category: 4, price: 18, short: "The mug from our cafés, in cream enamel with the cedar mark. Camp-proof.", tags: "gift, merchandise", weight: 240, stock: 7 },
      { title: "Tasting gift box", category: 4, price: 45, short: "Three 100 g bags from three continents, with tasting cards and brewing notes.", tags: "gift, tasting", weight: 420 },
      { title: "Barista course voucher", category: 4, price: 85, short: "A two-hour session on our café bar: espresso, milk and latte art. Valid for a year.", tags: "gift, workshop", weight: 20 }
    ],
    paragraphs: [
      "Roasted on Mondays and Thursdays and shipped within a day. Every bag carries its roast date.",
      "Choose whole bean, or tell us your brewer at checkout and we'll grind it to match.",
      "Packed in compostable bags with a one-way valve. Reseal after each use and keep away from light.",
      "We test everything we sell on our own brew bar for at least a month before it reaches the shop.",
      "Questions about what to choose? Our café team answers every message within a working day."
    ],
    discounts: [
      { code: "WELCOME10", description: "10% off a first order.", type: "percentage", amount: 10, active: true, startsDaysAgo: 300 },
      { code: "FREESHIP50", description: "Free shipping on orders over $50.", type: "free_shipping", amount: 0, minimum: 50, active: true, startsDaysAgo: 200 },
      { code: "GRINDER20", description: "$20 off the hand grinder with any coffee.", type: "fixed_amount", amount: 20, minimum: 100, limit: 50, active: true, startsDaysAgo: 40, endsInDays: 20 },
      { code: "SUMMER15", description: "Summer sale, 15% off single origins.", type: "percentage", amount: 15, active: false, startsDaysAgo: 160, endsInDays: -100 },
      { code: "STAFF30", description: "Staff and family discount.", type: "percentage", amount: 30, limit: 10, active: false, startsDaysAgo: 365 }
    ],
    reviewNotes: ["The roast date on the bag was two days before it arrived.", "Grind was spot on for my AeroPress.", "Lovely handwritten note in the box."],
    freeShippingOver: 50,
    shipping: 6
  },
  studio: {
    clients: [
      ["Juniper Street Café", "https://juniperstreet.example"],
      ["Oyelaran Bakery", "https://oyelaranbakery.example"],
      ["Northgate Co-working", "https://northgate.example"],
      ["Harbour Books & Coffee", "https://harbourbooks.example"],
      ["Moss & Fern", "https://mossandfern.example"]
    ],
    services: [
      ["Wholesale supply", "Weekly roasted coffee for cafés, restaurants and offices, delivered by our own van within 30 miles."],
      ["Barista training", "On-site training for new teams: espresso, milk, workflow and cleaning."],
      ["Equipment servicing", "Quarterly servicing for espresso machines and grinders, with loan equipment if anything needs repair."],
      ["Café setup consultancy", "Menu, equipment and bar layout for new cafés, from first sketch to opening day."]
    ],
    caseStudies: [
      { title: "Juniper Street Café doubles its morning trade", client: 0, services: [0, 1], sector: "hospitality", summary: "A neighbourhood café wanted coffee good enough to bring in the commuter crowd.", weeks: 6, results: [["Coffee sales", 104, "Morning trade, first month against the month before"], ["Training hours", 18, "Across the whole team in week one"]] },
      { title: "Coffee for 300 desks at Northgate", client: 2, services: [0, 2], sector: "community", summary: "A co-working space needed great coffee that didn't depend on a barista being in.", weeks: 4, results: [["Machine downtime", -80, "After moving to quarterly servicing"]] }
    ],
    examples: [
      { title: "Juniper Street Café partnership", summary: "How we set up a neighbourhood café's bar, trained the team and kept the coffee consistent through a busy first year.", client: 0, services: [0, 1, 3], format: "case-study", weeks: 6, tags: "wholesale, training, cafés" },
      { title: "Harbour Books brew bar", summary: "A bookshop adds a four-seat brew bar without losing a single shelf.", client: 3, services: [3], format: "launch-note", weeks: 3, tags: "wholesale, setup" }
    ],
    paragraphs: [
      "We started with a tasting of six coffees with the owners, then built the menu around the two they kept coming back to.",
      "Training ran over three mornings before opening, so the team learned on the real machine with real customers coming in.",
      "We set up a standing order that adjusts automatically after busy weeks, so they never run out on a Saturday."
    ]
  },
  pages: [
    ["Home", "/", "Small-lot coffee, roasted twice a week", "Fresh coffee from Cedar House: single origins, blends and subscriptions, roasted on Mondays and Thursdays."],
    ["Shop", "/shop", "Shop coffee and brewing gear", "Single origins, house blends, subscriptions and the brewing gear we use ourselves."],
    ["Subscriptions", "/subscriptions", "Coffee subscriptions", "Fresh coffee every two or four weeks. Pause, skip or change any time."],
    ["Our cafés", "/cafes", "Visit our cafés", "Two neighbourhood cafés with a brew bar, pastries and good light. Opening times and directions."],
    ["Wholesale", "/wholesale", "Wholesale coffee for cafés and offices", "Roasted coffee, training and equipment servicing for cafés, restaurants and offices."],
    ["About", "/about", "About Cedar House", "How a single roaster in a garage became two cafés and a roastery. Our story and our sourcing."],
    ["Contact", "/contact", "Contact us", "Questions about an order, wholesale or our cafés? We answer within a working day."],
    ["FAQ", "/faq", "Frequently asked questions", "Shipping, subscriptions, grind sizes and returns."],
    ["Shipping & returns", "/shipping", "Shipping and returns", "Shipping is $6, free over $50. Don't like a coffee? We'll replace it or refund you."]
  ],
  redirects: [
    ["shop/house-blend", "/shop/ember-house-blend-250-g", "301", "Renamed when the blend became Ember."],
    ["subscribe", "/subscriptions", "301", "Old link from printed cards."],
    ["cafe", "/cafes", "301", ""],
    ["blog", "https://journal.cedarhouse.example", "301", "The journal moved to its own site."],
    ["blog/pour-over-guide", "https://journal.cedarhouse.example/pour-over-guide", "301", ""],
    ["trade", "/wholesale", "308", ""],
    ["gift", "/shop/gift-subscription-3-months", "302", "Seasonal: points at gift subscriptions until January."],
    ["mill-street", "/cafes#mill-street", "302", "Opening campaign link."],
    ["returns", "/shipping", "301", ""],
    ["shop/hand-grinder-v1", "/shop/hand-grinder-steel-burrs", "301", "Old grinder model."]
  ],
  messages: {
    contact: [
      "My last bag arrived without a roast date on it. Can you tell me when it was roasted?",
      "Do you have any gluten-free pastries at the Mill Street café?",
      "I'd like to move my subscription delivery to Fridays. Is that possible?",
      "Can I book the latte art workshop for a group of six?",
      "The grinder I bought makes a squeaking noise. Is that normal?"
    ],
    inquiry: [
      "We're opening a 40-seat café in the spring and would love to talk about wholesale and training.",
      "Our office of 80 people is looking for a new coffee supplier with machine servicing included.",
      "We run a bakery with two counters and are interested in a house espresso blend.",
      "Could you quote for coffee and two days of barista training for a hotel breakfast team?"
    ]
  },
  forms: ["contact", "newsletter", "inquiry", "newsletter"],
  cities: [["Portland", "US", "97205"], ["Seattle", "US", "98101"], ["Boise", "US", "83702"], ["Tacoma", "US", "98402"], ["Eugene", "US", "97401"], ["Spokane", "US", "99201"], ["Bend", "US", "97701"], ["Olympia", "US", "98501"]],
  sizes: { customers: 48, orders: 130, reviews: 42, submissions: 36, unusedAssets: 8 },
  settingsStatus: "draft"
};

export const cedarJournal: BrandKit = {
  workspace: "cedar-house",
  site: "journal",
  name: "The Cedar House Journal",
  domain: "journal.cedarhouse.example",
  palette: ["#3d2b22", "#a9714b", "#f3eadb"],
  seed: 1202,
  description: "Stories from the farms, the roastery and our cafés, and guides to brewing better coffee at home.",
  twitter: "@cedarhousecoffee",
  locale: "en_US",
  analytics: { provider: "plausible", id: "journal.cedarhouse.example", consent: false },
  orderPrefix: "CHJ",
  authors: [
    { name: "Hannah Reid", role: "Head of Coffee", bio: "Hannah writes about sourcing and the farms we buy from." },
    { name: "Lena Fischer", role: "Café Manager", bio: "Lena writes about the cafés, the team and the people who come in every day." },
    { name: "Esme Holloway", role: "Guest writer", bio: "Esme is a food writer who spent a harvest season with our partner farms." }
  ],
  categories: [
    { name: "Field notes", description: "Dispatches from origin trips and harvests." },
    { name: "At home", description: "Brewing guides and recipes for your kitchen." },
    { name: "People", description: "The farmers, roasters and baristas behind every cup." },
    { name: "Seasons", description: "What we're roasting and drinking right now." }
  ],
  articles: [
    { title: "Harvest week in Huila", excerpt: "Five days, three farms and one very muddy truck. A diary from the Colombian harvest.", category: 0, tags: "origins, colombia", featured: true },
    { title: "The perfect AeroPress, inverted", excerpt: "Flip it, steep it, press it. The method our café team swears by.", category: 1, tags: "aeropress, brewing" },
    { title: "Twenty years on the same hillside", excerpt: "Doña Marisol has grown coffee on her farm since 2005. She has opinions about fermentation.", category: 2, tags: "people, colombia" },
    { title: "What we're drinking this autumn", excerpt: "Three coffees to see you through the darker evenings, and how to brew each one.", category: 3, tags: "seasonal, autumn" },
    { title: "A morning with our head roaster", excerpt: "Daniel starts the roaster at six. By seven he's tasted the first batch and changed the profile twice.", category: 2, tags: "people, roastery" },
    { title: "French press, revisited", excerpt: "The humble cafetière makes a cleaner cup than you'd think, with one small change.", category: 1, tags: "french press, brewing" },
    { title: "Drying beds and patience", excerpt: "Why natural-process coffee takes three weeks in the sun and constant turning by hand.", category: 0, tags: "processing, origins" },
    { title: "Iced coffee for people who don't like iced coffee", excerpt: "Flash-brewed over ice, it keeps all the sweetness and none of the stale taste.", category: 1, tags: "iced coffee, summer" },
    { title: "The regulars of Mill Street", excerpt: "Twelve portraits of the people who keep our second café busy before nine.", category: 2, tags: "people, cafés" },
    { title: "Spring lots have landed", excerpt: "Two new Ethiopians and a Kenyan we've waited a year for.", category: 3, tags: "seasonal, new coffee" },
    { title: "Notes from a cupping table in Sidama", excerpt: "Forty cups before lunch, and the one lot that made everyone go quiet.", category: 0, tags: "origins, ethiopia, cupping" },
    { title: "Moka pot without the burnt taste", excerpt: "Start with hot water, take it off the heat early, and stop blaming the coffee.", category: 1, tags: "moka pot, brewing" },
    { title: "Our café team's favourite pastries", excerpt: "We asked everyone on the bar to choose one pastry and one coffee to go with it.", category: 2, tags: "people, food" },
    { title: "Winter blends and why we make them", excerpt: "A heavier, sweeter espresso for the darkest months of the year.", category: 3, tags: "seasonal, blends" },
    { title: "The cooperative that built a school", excerpt: "How premiums from a decade of direct trade turned into twelve classrooms.", category: 0, tags: "origins, community" },
    { title: "Weighing your coffee changes everything", excerpt: "A $15 scale is the best upgrade you can make. Here's why.", category: 1, tags: "brewing, equipment" },
    { title: "Behind the bar at the regional championships", excerpt: "What our barista learned from fourteen minutes on stage.", category: 2, tags: "competition, people" },
    { title: "Summer reading, with coffee", excerpt: "Five books our team loved this year, each paired with a coffee from the shop.", category: 3, tags: "seasonal, reading" },
    { title: "Sorting cherries by hand", excerpt: "Why the best lots are still picked and sorted one cherry at a time.", category: 0, tags: "origins, harvest" },
    { title: "Make better coffee with the beans you have", excerpt: "Before you buy anything, try these four free changes.", category: 1, tags: "brewing, guides" },
    { title: "Ten years of Cedar House", excerpt: "From one secondhand roaster in a garage to two cafés and a team of twenty-two.", category: 2, tags: "anniversary, story" },
    { title: "Holiday gift guide", excerpt: "For the coffee obsessive, the curious beginner and everyone in between.", category: 3, tags: "gifts, seasonal" }
  ],
  prose: coffeeProse,
  faqs: [
    ["general", "Can I pitch a story for the journal?", "Yes. Send a short outline to the editors through the [contact form](/contact)."],
    ["general", "How often do you publish?", "Usually once a week, on Thursdays, with extra posts around harvests."],
    ["account", "How do I unsubscribe from the newsletter?", "Every newsletter has an unsubscribe link at the bottom. One click and you're off the list."],
    ["general", "Can I reuse your photos?", "Please ask first. Most photos belong to the farms and photographers we work with."]
  ],
  testimonials: [
    ["Gus Brennan", "Newsletter reader", "The only newsletter I read the day it arrives.", 5],
    ["Leila Haddad", "Home brewer", "The AeroPress guide changed my mornings.", 5],
    ["Owen Quinlan", "Reader", "Beautiful writing about farming, of all things.", 4]
  ],
  pages: [
    ["Home", "/", "Stories from Cedar House", "Stories from the farms, the roastery and our cafés, and guides to better coffee at home."],
    ["Archive", "/archive", "Journal archive", "Every story we've published, by season and topic."],
    ["About the journal", "/about", "About the journal", "Who writes the Cedar House Journal and why."],
    ["Newsletter", "/newsletter", "Get the newsletter", "One email a week with new stories and coffee news."],
    ["Contributors", "/contributors", "Our contributors", "The roasters, baristas and guest writers behind the journal."]
  ],
  redirects: [
    ["stories", "/archive", "301", ""],
    ["subscribe", "/newsletter", "301", "Old link in the print zine."],
    ["harvest-2025", "/harvest-week-in-huila", "302", "Campaign link."],
    ["writers", "/contributors", "301", ""],
    ["shop", "https://cedarhouse.example/shop", "302", "Sends readers to the main site's shop."]
  ],
  messages: {
    contact: [
      "I loved the Huila harvest diary. Will there be a follow-up after the next harvest?",
      "Is the AeroPress recipe 15 g or 17 g? The photo and the text disagree.",
      "I'm a photographer heading to Ethiopia in March. Would you be interested in a photo essay?"
    ],
    inquiry: ["We'd like to republish your harvest diary in our food magazine. Who should we speak to?"]
  },
  forms: ["newsletter", "newsletter", "newsletter", "contact"],
  cities: [["Portland", "US", "97205"]],
  sizes: { customers: 0, orders: 0, reviews: 0, submissions: 44, unusedAssets: 6 },
  settingsStatus: "published"
};

export const fieldworkMain: BrandKit = {
  workspace: "fieldwork-studio",
  site: "main",
  name: "Fieldwork Studio",
  domain: "fieldwork.example",
  palette: ["#2f3e46", "#84a98c", "#e9edc9"],
  seed: 2101,
  description: "Fieldwork is a small architecture practice designing homes, workplaces and community buildings that age well.",
  twitter: "@fieldworkstudio",
  locale: "en_GB",
  analytics: { provider: "fathom", id: "FWSTDIO1", consent: true },
  orderPrefix: "FW",
  authors: [
    { name: "Oskar Lund", role: "Founding partner", bio: "Oskar founded Fieldwork after twelve years designing schools and libraries. He still draws every first sketch by hand." },
    { name: "Noor Rahman", role: "Partner", bio: "Noor leads the practice's housing and workplace projects and teaches a design studio one afternoon a week." },
    { name: "Callum Thorne", role: "Associate architect", bio: "Callum runs projects from planning to handover and writes most of our notes on materials." },
    { name: "Ada Fontaine", role: "Studio manager", bio: "Ada keeps the studio running, organises the open studio evenings and edits the journal." }
  ],
  categories: [
    { name: "Practice notes", description: "How we work, and what we're learning along the way." },
    { name: "Projects", description: "Updates from projects on site and recently finished." },
    { name: "Materials", description: "Timber, brick, lime and the details that make them last." },
    { name: "Events", description: "Talks, open studios and exhibitions." }
  ],
  articles: [
    { title: "Why we start every project with a site walk", excerpt: "Before any drawing, we spend a morning on site with the people who'll use the building.", category: 0, tags: "process, practice", featured: true },
    { title: "The Alder Row houses are on site", excerpt: "Groundworks are done and the timber frames go up next month. Photos from week twelve.", category: 1, tags: "housing, on site" },
    { title: "Lime plaster, explained", excerpt: "It breathes, it moves and it's forgiving. Why we keep specifying it for old buildings.", category: 2, tags: "materials, retrofit" },
    { title: "Open studio evening, 21 March", excerpt: "Drawings, models and a glass of something. Everyone is welcome.", category: 3, tags: "events, open studio" },
    { title: "Designing for repair", excerpt: "Every building needs fixing eventually. We draw the details so the next builder can.", category: 0, tags: "practice, longevity" },
    { title: "Cross-laminated timber, two years on", excerpt: "What we'd do the same and what we'd change on our first CLT building.", category: 2, tags: "materials, timber" },
    { title: "The library extension wins a regional award", excerpt: "Kiln Lane Library was recognised for its reading room and the way it meets the street.", category: 1, tags: "awards, libraries", featured: true },
    { title: "A day in the model workshop", excerpt: "Card, cork and a lot of patience: how our models help clients see the space.", category: 0, tags: "models, process" },
    { title: "Brick by brick at Granary Court", excerpt: "Reclaimed bricks from the old granary make up a third of the new facade.", category: 2, tags: "materials, reuse" },
    { title: "Talk: small buildings, big decisions", excerpt: "Oskar talks about community buildings on a tight budget at the city architecture festival.", category: 3, tags: "talks, events" },
    { title: "What a planning officer taught us", excerpt: "Twelve years of planning applications distilled into five habits.", category: 0, tags: "planning, practice" },
    { title: "Handover is not the end", excerpt: "We visit every building a year after handover. Here's what we look for.", category: 0, tags: "aftercare, practice" }
  ],
  prose: {
    paragraphs: [
      "Good buildings start with good questions. We spend the first weeks of any project listening more than drawing.",
      "We prefer materials that get better with age: timber that silvers, brick that weathers, lime that softens.",
      "Every project has a fixed budget and a long life. Our job is to spend the money where people will feel it every day.",
      "We draw by hand early on because it keeps conversations open. The computer comes later, when decisions need to be exact.",
      "Daylight is the cheapest material we use. Most of our early sketches are about where the sun falls at nine in the morning.",
      "The best compliment a building can get is that nobody notices it needed work."
    ],
    headings: ["Listening first", "On site", "The details", "What we learned", "Light and air", "Looking after it"],
    bullets: ["Measure the site at different times of day", "Talk to the neighbours early", "Choose materials that can be repaired", "Draw the junctions at full size", "Plan for the second owner, not just the first", "Keep the services accessible", "Visit after a year"],
    quotes: [
      "A building is a promise to people who haven't been born yet.",
      "We didn't want it to look new for long.",
      "The best spaces feel inevitable once they're built.",
      "Fieldwork listened to every one of us, then gave us a building better than we asked for."
    ]
  },
  faqs: [
    ["general", "What kind of projects do you take on?", "Homes, small workplaces and community buildings, usually between 50 and 1,500 square metres."],
    ["general", "How much does an architect cost?", "Our fees are usually 10–14% of the build cost, depending on the project. We give a fixed fee for each stage after our first meeting."],
    ["general", "Do you work outside the city?", "Yes, anywhere within about two hours. Further away if the project is right."],
    ["general", "How long does planning take?", "Eight to thirteen weeks for most applications once submitted. We'll tell you early if we expect a longer process."],
    ["products", "Can I buy your monographs outside the UK?", "Yes. Books ship worldwide; prints ship to the UK and EU only."],
    ["orders", "When will my print ship?", "Prints are made to order and ship within ten working days."],
    ["returns", "Can I return a book?", "Unopened books can be returned within 30 days."],
    ["general", "Do you offer work experience?", "We host two students each summer. Applications open in February."]
  ],
  testimonials: [
    ["Rosa Castillo", "Head librarian, Kiln Lane Library", "Fieldwork listened to every one of us, then gave us a building better than we asked for.", 5],
    ["Malik Iqbal", "Homeowner, Alder Row", "They made planning feel easy and the builder actually enjoyed working from their drawings.", 5],
    ["Freya Lindqvist", "Director, Granary Court Trust", "The reclaimed brick was their idea. Now it's the first thing everyone mentions.", 5],
    ["Kenji Sato", "Founder, Sato & Ueda Design", "Our studio finally has light, quiet and somewhere to make a proper coffee.", 4],
    ["Hana Novak", "Chair, Orchard Lane Community Hall", "On budget, on time and the hall is booked every night of the week.", 5],
    ["Dario Gallo", "Developer", "Thoughtful, practical and good at saying no when it matters.", 4]
  ],
  shop: {
    categories: [
      { name: "Books", description: "Monographs and essays on the practice's work." },
      { name: "Prints", description: "Limited-edition prints of our hand drawings." }
    ],
    products: [
      { title: "Fieldwork: Ten Buildings", category: 0, price: 38, short: "A 240-page monograph of the practice's first ten buildings, with drawings and essays.", tags: "book, monograph", weight: 1400 },
      { title: "Notes on Repair", category: 0, price: 16, short: "A short book of essays on designing buildings that can be fixed.", tags: "book, essays", weight: 300 },
      { title: "Kiln Lane Library, section print", category: 1, price: 65, short: "A giclée print of the hand-drawn section through the reading room. Edition of 50.", tags: "print, library", weight: 200 },
      { title: "Alder Row, elevation print", category: 1, price: 65, short: "The street elevation of the Alder Row houses, from the original planning drawings. Edition of 50.", tags: "print, housing", weight: 200, stock: 4 },
      { title: "Granary Court, brick study print", category: 1, price: 55, short: "A study of the reclaimed brick bond on the granary facade. Edition of 30.", tags: "print, materials", weight: 200 },
      { title: "Set of three postcards", category: 1, price: 9, short: "Three postcards from our sketchbooks, printed on recycled card.", tags: "postcards, gift", weight: 40 },
      { title: "Studio sketchbook", category: 0, price: 24, short: "The A5 sketchbook we use in the studio, with our grid printed on every page.", tags: "stationery, gift", weight: 260 }
    ],
    paragraphs: [
      "Printed in a small run by an independent press, on paper from sustainably managed forests.",
      "Every print is signed and numbered by the architect who made the original drawing.",
      "Ships flat between card in a recyclable sleeve.",
      "Profits from the shop pay for our summer student placements."
    ],
    discounts: [
      { code: "OPENSTUDIO", description: "10% off for open studio guests.", type: "percentage", amount: 10, active: true, startsDaysAgo: 20, endsInDays: 30 },
      { code: "STUDENT20", description: "20% off books for architecture students.", type: "percentage", amount: 20, active: true, startsDaysAgo: 300 }
    ],
    reviewNotes: ["Beautifully printed.", "Packed with real care."],
    freeShippingOver: 60,
    shipping: 7
  },
  studio: {
    clients: [
      ["Kiln Lane Library", "https://kilnlanelibrary.example"],
      ["Alder Row Housing Co-op", "https://alderrow.example"],
      ["Granary Court Trust", "https://granarycourt.example"],
      ["Sato & Ueda Design", "https://satoueda.example"],
      ["Orchard Lane Community Hall", "https://orchardlanehall.example"],
      ["Harbour View Surgery", "https://harbourviewsurgery.example"],
      ["Linden Avenue Primary School", "https://lindenprimary.example"]
    ],
    services: [
      ["Architecture", "Full architectural services from feasibility to handover."],
      ["Retrofit", "Making existing buildings warmer, brighter and cheaper to run."],
      ["Planning", "Planning applications, heritage statements and pre-application advice."],
      ["Interiors", "Joinery, lighting and furniture designed with the building."],
      ["Feasibility studies", "What a site can hold, what it might cost and how long it will take."]
    ],
    caseStudies: [
      { title: "Kiln Lane Library extension", client: 0, services: [0, 2, 3], sector: "community", summary: "A Victorian library needed a reading room, step-free access and a front door that welcomed the street.", weeks: 64, results: [["Visitors", 46, "First year after reopening, against the last full year before"], ["Energy use", -38, "Per square metre, measured over twelve months"]] },
      { title: "Alder Row cooperative housing", client: 1, services: [0, 2], sector: "community", summary: "Twelve homes for a housing cooperative, built from timber on a narrow brownfield site.", weeks: 96, results: [["Homes", 12, "Two, three and four bedrooms"], ["Embodied carbon", -52, "Against a typical masonry scheme"]] },
      { title: "Granary Court restoration", client: 2, services: [1, 2], sector: "community", summary: "A derelict grain store turned into workshops and a café, reusing a third of its own bricks.", weeks: 72, results: [["Bricks reused", 34, "Share of the new facade made from reclaimed brick"]] },
      { title: "Sato & Ueda studio", client: 3, services: [1, 3], sector: "hospitality", summary: "A design studio in a former print works, with north light and a kitchen at its heart.", weeks: 20, results: [["Daylight", 60, "Increase in average daylight factor at desks"]] },
      { title: "Orchard Lane Community Hall", client: 4, services: [0, 4], sector: "community", summary: "A village hall rebuilt on its old footprint for a third less than the original estimate.", weeks: 48, results: [["Bookings", 70, "Evening bookings, first six months"], ["Budget", -33, "Final cost against the first estimate"]] },
      { title: "Harbour View Surgery refit", client: 5, services: [1, 3], sector: "community", summary: "A GP surgery reorganised around calmer waiting areas and more daylight in every consulting room.", weeks: 26, results: [["Consulting rooms", 8, "Each with an openable window"]] },
      { title: "Linden Avenue outdoor classroom", client: 6, services: [0, 4], sector: "community", summary: "A timber pavilion so every class can learn outside at least once a week.", weeks: 14, results: [["Lessons outside", 300, "A term, across the whole school"]] }
    ],
    examples: [
      { title: "Kiln Lane Library, a reading room for everyone", summary: "How a Victorian library gained a light-filled reading room, step-free access and a front door that welcomes the street.", client: 0, services: [0, 2, 3], format: "case-study", weeks: 64, tags: "libraries, community, extension" },
      { title: "Alder Row topping out", summary: "The last timber panel went in on Friday. A note from site.", client: 1, services: [0], format: "launch-note", weeks: 96, tags: "housing, timber" },
      { title: "How we run a retrofit survey", summary: "Our step-by-step process for understanding an old building before changing it.", client: 2, services: [1], format: "process", weeks: 2, tags: "retrofit, process" },
      { title: "Granary Court opens", summary: "Workshops, a café and a yard full of people where there used to be pigeons.", client: 2, services: [1, 2], format: "launch-note", weeks: 72, tags: "reuse, opening" },
      { title: "Designing the outdoor classroom", summary: "Sketches, models and a lot of advice from eight-year-olds.", client: 6, services: [0], format: "process", weeks: 14, tags: "schools, timber" }
    ],
    paragraphs: [
      "We spent the first month on site and in conversation with the people who would use the building every day.",
      "The structure is timber above a simple concrete plinth, so it can be taken apart and reused when its time comes.",
      "We kept everything that could be kept, and drew new parts to sit quietly beside the old.",
      "Lighting, joinery and furniture were designed alongside the building, so nothing feels added on later."
    ]
  },
  pages: [
    ["Home", "/", "Architecture that ages well", "Fieldwork designs homes, workplaces and community buildings that get better with time."],
    ["Work", "/work", "Our work", "Libraries, housing, studios and community buildings by Fieldwork Studio."],
    ["Practice", "/practice", "About the practice", "A small architecture studio led by two partners, with a team of nine."],
    ["Journal", "/journal", "Journal", "Notes on practice, materials and projects on site."],
    ["Services", "/services", "What we do", "Architecture, retrofit, planning and interiors."],
    ["Shop", "/shop", "Books and prints", "Monographs, essays and limited-edition prints of our drawings."],
    ["Contact", "/contact", "Start a project", "Tell us about your site and what you'd like to build."],
    ["Careers", "/careers", "Work with us", "Open roles and summer placements at Fieldwork Studio."]
  ],
  redirects: [
    ["projects", "/work", "301", "Old site structure."],
    ["projects/kiln-lane", "/work/kiln-lane-library-extension", "301", ""],
    ["projects/alder-row", "/work/alder-row-cooperative-housing", "301", ""],
    ["about", "/practice", "301", ""],
    ["news", "/journal", "301", ""],
    ["open-studio", "/journal/open-studio-evening-21-march", "302", "Event link on posters."],
    ["store", "/shop", "301", ""],
    ["jobs", "/careers", "301", ""],
    ["festival-talk", "/journal/talk-small-buildings-big-decisions", "307", "Short link for the festival programme."]
  ],
  messages: {
    contact: [
      "Are you taking on new residential projects this year?",
      "I'm a student and would love to visit the studio. Do you run open days?",
      "Could you recommend a structural engineer for a small extension?"
    ],
    inquiry: [
      "We're a community group with a site and a small grant, looking for help with a feasibility study for a new hall.",
      "We'd like to convert a 1930s garage into a studio and need planning advice.",
      "Our school is planning an outdoor classroom and we loved the Linden Avenue project.",
      "We own a listed farmhouse and want to make it warmer without losing its character.",
      "A housing cooperative of nine households is looking for an architect for a new-build scheme."
    ]
  },
  forms: ["inquiry", "contact", "inquiry", "newsletter"],
  cities: [["Bristol", "GB", "BS1 4DJ"], ["Bath", "GB", "BA1 1LZ"], ["Cardiff", "GB", "CF10 1EP"], ["Exeter", "GB", "EX1 1HS"]],
  sizes: { customers: 16, orders: 26, reviews: 10, submissions: 30, unusedAssets: 10 },
  settingsStatus: "published"
};

export const northlineMain: BrandKit = {
  workspace: "northline-goods",
  site: "main",
  name: "Northline Goods",
  domain: "northline.example",
  palette: ["#1d3557", "#e76f51", "#f1faee"],
  seed: 3101,
  description: "Northline makes durable outdoor and home goods, built to be repaired, with a lifetime repair promise on everything we sell.",
  twitter: "@northlinegoods",
  locale: "en_US",
  analytics: { provider: "ga4", id: "G-NL4X7Q2M9K", consent: true },
  orderPrefix: "NL",
  authors: [
    { name: "Grace Whitfield", role: "Founder", bio: "Grace started Northline from a garage workshop repairing other people's tents. She still answers the repair inbox on Fridays." },
    { name: "Mateo Ruiz", role: "Product lead", bio: "Mateo designs and field-tests every Northline product, usually somewhere cold and wet." },
    { name: "Bea Achterberg", role: "Repair workshop lead", bio: "Bea runs the repair workshop and has patched more than four thousand jackets." }
  ],
  categories: [
    { name: "Field guides", description: "How to choose, use and look after outdoor gear." },
    { name: "Repair", description: "Fixes you can do at home, and what we do in the workshop." },
    { name: "Company", description: "News, launches and how we make things." }
  ],
  articles: [
    { title: "How to pack for a three-day hike", excerpt: "A checklist that fits in a 40-litre pack, with room for a proper breakfast.", category: 0, tags: "packing, hiking, guides", featured: true },
    { title: "Patch a down jacket in ten minutes", excerpt: "A repair patch, a clean surface and a warm iron. No sewing needed.", category: 1, tags: "repair, jackets" },
    { title: "Introducing the Ridge 40 pack", excerpt: "Two years of testing went into our first pack with a fully repairable frame.", category: 2, tags: "launch, packs", featured: true },
    { title: "Waxing canvas, the right way", excerpt: "Warm the wax, work it in, let it cure overnight. Your bag will thank you.", category: 1, tags: "repair, canvas, care" },
    { title: "Choosing a tent for wild camping", excerpt: "Weight, space and wind: the three trade-offs that matter.", category: 0, tags: "tents, camping, guides" },
    { title: "Our lifetime repair promise, explained", excerpt: "If it breaks, send it back. Here's what that covers and how it works.", category: 2, tags: "repair, promise" },
    { title: "Cooking outdoors without the faff", excerpt: "One pot, one stove and five meals that don't taste like camping food.", category: 0, tags: "cooking, camp kitchen" },
    { title: "Inside the repair workshop", excerpt: "Four benches, two sewing machines and a wall of zips. Where broken gear gets a second life.", category: 1, tags: "repair, workshop" },
    { title: "Spring collection is coming", excerpt: "Lighter layers, a new colour and the return of the canvas tote.", category: 2, tags: "launch, spring" }
  ],
  prose: {
    paragraphs: [
      "We design everything to be taken apart. Buckles unscrew, zips can be replaced and patches come in every colour we sell.",
      "Most gear fails at the same few points. We reinforce those first and keep spare parts for at least ten years.",
      "Every product is tested for a full season by our team and a group of customers before it goes on sale.",
      "We publish the factory, materials and repair cost of every product we make.",
      "Looking after gear is mostly about keeping it clean and dry. The rest is small repairs, done early.",
      "Buying less but better is the most sustainable choice most of us can make."
    ],
    headings: ["Before you go", "What to look for", "Doing the repair", "How we tested it", "Looking after it", "What's next"],
    bullets: ["Check your seams before every trip", "Dry everything fully before storing", "Carry a repair kit with tape and a spare buckle", "Wash down only with down wash", "Pack heavy items close to your back", "Re-proof waterproofs once a season", "Store tents loosely, not in their bag"],
    quotes: [
      "The most sustainable jacket is the one you already own.",
      "If we can't repair it, we don't make it.",
      "Gear should outlast the trip, and the next fifty after that.",
      "Every repair tells you something about the next design."
    ]
  },
  faqs: [
    ["orders", "When will my order ship?", "Orders placed before 2 pm ship the same working day."],
    ["orders", "Can I change my order?", "Yes, until it ships. Reply to your confirmation email."],
    ["shipping", "How much is shipping?", "$8 within the US, free on orders over $100."],
    ["shipping", "Do you ship to Canada?", "Yes, with duties paid at checkout. Delivery takes 4–7 working days."],
    ["returns", "What's your returns policy?", "Unused items can be returned within 60 days for a full refund."],
    ["returns", "How does the lifetime repair promise work?", "Send us anything we've made and we'll repair it for free, or at cost if the damage is accidental. [Start a repair](/repair)."],
    ["products", "What sizes do your jackets come in?", "XS to XXL, with a fit guide on every product page."],
    ["products", "Are your products waterproof?", "Our shells and tents are fully waterproof. Canvas bags are water-resistant once waxed."],
    ["products", "Do you sell spare parts?", "Yes: buckles, zips, poles and patches are in **Repair & care**."],
    ["account", "How do I track my repair?", "Sign in and open **Repairs**. Each step is updated by the workshop."],
    ["account", "Can I check out as a guest?", "Yes. You can create an account afterwards to see your order history."],
    ["general", "Where are your products made?", "In four partner factories in Portugal, Vietnam and the US. Each product page names its factory."],
    ["general", "Do you have a shop I can visit?", "Our workshop in Duluth is open on Saturdays for repairs and collections."],
    ["general", "Do you offer corporate gifting?", "Yes, with engraving and custom packaging for orders of 25 or more."]
  ],
  testimonials: [
    ["Wren Kowalski", "Thru-hiker", "My Northline shell has done two long trails and one repair. Still waterproof.", 5],
    ["Samir Okafor", "Scout leader", "We kitted out the whole troop. The repair promise sold it to the parents.", 5],
    ["Ivy Pereira", "Weekend camper", "The camp kitchen set is the first one I haven't had to replace.", 5],
    ["Joel Bianchi", "Customer", "Sent my pack in for a buckle and got it back in a week with the straps re-stitched too.", 5],
    ["Ume Tanaka", "Photographer", "Waxed tote takes my camera gear and a laptop and still looks good after three years.", 4],
    ["Cleo Sandoval", "Climber", "Light, tough and honest about what it's for.", 4],
    ["Hugo Vance", "Hiking guide", "I recommend Northline to every group I take out.", 5],
    ["Kira Duarte", "Customer", "Took a month to restock my size, but worth the wait.", 3]
  ],
  shop: {
    categories: [
      { name: "Camp kitchen", description: "Stoves, pots and utensils that pack small and last." },
      { name: "Shelter", description: "Tents, tarps and everything to sleep well outside." },
      { name: "Packs & bags", description: "Packs, totes and duffels built to be repaired." },
      { name: "Layers", description: "Shells, insulation and base layers." },
      { name: "Home goods", description: "Blankets, mugs and things for the cabin or the kitchen table." },
      { name: "Repair & care", description: "Patches, wax, spare parts and repair kits." }
    ],
    products: [
      { title: "Trailhead stove", category: 0, price: 79, short: "A compact canister stove with a wide burner for even simmering.", tags: "stove, cooking", weight: 210 },
      { title: "Titanium pot, 900 ml", category: 0, price: 54, short: "Light enough to forget, strong enough to last decades.", tags: "cookware, titanium", weight: 120 },
      { title: "Camp kitchen set", category: 0, price: 96, compareAt: 120, short: "Pot, pan, two bowls and a spork that nest into one stuff sack.", tags: "cookware, set", weight: 640 },
      { title: "Folding spork, set of 2", category: 0, price: 14, short: "Stainless steel, folds to pocket size.", tags: "utensils", weight: 60 },
      { title: "Enamel camp mug", category: 0, price: 16, short: "Classic enamel in five colours. Goes on the stove, in the dishwasher, on the trail.", tags: "mug, enamel", weight: 180 },
      { title: "Ridge 2 tent", category: 1, price: 389, short: "A two-person, three-season tent with a replaceable pole set and two doors.", tags: "tent, 3-season", weight: 1650 },
      { title: "Ridge 1 tent", category: 1, price: 319, short: "The solo version of the Ridge, with a single tall vestibule.", tags: "tent, solo", weight: 1180 },
      { title: "Storm tarp, 3 × 3 m", category: 1, price: 129, short: "A silnylon tarp with 16 tie-outs, for shelter in any configuration.", tags: "tarp, shelter", weight: 540 },
      { title: "Down sleeping quilt", category: 1, price: 289, short: "A responsibly sourced down quilt rated to −5 °C.", tags: "sleep, down", weight: 720 },
      { title: "Inflatable sleeping mat", category: 1, price: 149, short: "Seven centimetres thick and repairable with the included kit.", tags: "sleep, mat", weight: 520, stock: 9 },
      { title: "Ridge 40 pack", category: 2, price: 219, short: "A 40-litre pack with a fully repairable frame and replaceable hip belt.", tags: "pack, hiking", weight: 1250 },
      { title: "Ridge 28 daypack", category: 2, price: 149, short: "A daypack with a hydration sleeve and a stash pocket for wet layers.", tags: "pack, daypack", weight: 780 },
      { title: "Waxed canvas tote", category: 2, price: 89, short: "Heavy waxed canvas with leather handles. Gets better every year.", tags: "tote, canvas", weight: 820 },
      { title: "Duffel, 60 L", category: 2, price: 139, short: "A tough duffel with backpack straps that tuck away.", tags: "duffel, travel", weight: 1100 },
      { title: "Hip pack", category: 2, price: 49, short: "Everything you need within reach: phone, snacks and a map.", tags: "hip pack", weight: 210 },
      { title: "Field shell jacket", category: 3, price: 279, short: "A three-layer waterproof shell with pit zips and a helmet-compatible hood.", tags: "jacket, waterproof", weight: 420 },
      { title: "Field shell trousers", category: 3, price: 189, short: "Full-length side zips so they go on over boots.", tags: "trousers, waterproof", weight: 360 },
      { title: "Down jacket", category: 3, price: 249, short: "Warm, packable and backed by our patch kit.", tags: "jacket, down", weight: 380 },
      { title: "Merino base layer", category: 3, price: 79, short: "A 200 gsm merino top that doesn't smell after a week.", tags: "base layer, merino", weight: 210 },
      { title: "Fleece midlayer", category: 3, price: 99, short: "Recycled grid fleece that breathes when you're working hard.", tags: "fleece, midlayer", weight: 320, stock: 0 },
      { title: "Wool beanie", category: 3, price: 29, short: "Knitted in the US from undyed wool.", tags: "hat, wool", weight: 80 },
      { title: "Wool camp blanket", category: 4, price: 129, short: "A heavy wool blanket woven in a family mill. For the cabin, the car or the porch.", tags: "blanket, wool", weight: 1600 },
      { title: "Cabin mug, set of 4", category: 4, price: 48, short: "Stoneware mugs glazed in Northline blue.", tags: "mugs, stoneware", weight: 1400 },
      { title: "Lantern", category: 4, price: 59, short: "A rechargeable lantern with a warm light and a three-day battery.", tags: "lantern, light", weight: 340 },
      { title: "Firewood carrier", category: 4, price: 69, short: "Waxed canvas and leather, sized for a week of logs.", tags: "firewood, canvas", weight: 900 },
      { title: "Repair patch kit", category: 5, price: 12, short: "Twelve self-adhesive patches in our colours, plus a seam sealer.", tags: "repair, patches", weight: 50 },
      { title: "Canvas wax, 80 g", category: 5, price: 15, short: "Our own wax blend for re-proofing canvas bags and jackets.", tags: "repair, wax, care", weight: 100 },
      { title: "Spare buckle set", category: 5, price: 9, short: "Replacement buckles for every Northline pack.", tags: "repair, spare parts", weight: 40 },
      { title: "Tent pole repair sleeve", category: 5, price: 7, short: "Gets a broken pole home in one piece.", tags: "repair, tents", weight: 20 },
      { title: "Down wash, 300 ml", category: 5, price: 14, short: "Gentle wash that keeps down lofty.", tags: "care, down", weight: 330 },
      { title: "Field repair kit", category: 5, price: 34, short: "Needles, thread, patches, a spare buckle and a mini multitool in one pouch.", tags: "repair, kit", weight: 180 },
      { title: "Gift card", category: 4, price: 50, short: "Digital gift card, delivered by email on the date you choose.", tags: "gift", weight: 0 }
    ],
    paragraphs: [
      "Covered by our lifetime repair promise. If it breaks, send it back and we'll fix it.",
      "Made in a partner factory we visit twice a year. The factory is named on the label.",
      "Every material is chosen to be repaired: we stock spare parts for at least ten years.",
      "Field-tested by our team and a group of customers for a full season before launch.",
      "Ships in recycled packaging with no plastic."
    ],
    discounts: [
      { code: "TRAILHEAD15", description: "15% off your first order.", type: "percentage", amount: 15, active: true, startsDaysAgo: 340 },
      { code: "FREESHIP", description: "Free US shipping, any order.", type: "free_shipping", amount: 0, active: true, startsDaysAgo: 30, endsInDays: 10 },
      { code: "REPAIR10", description: "$10 off after a workshop repair.", type: "fixed_amount", amount: 10, minimum: 50, active: true, startsDaysAgo: 200 },
      { code: "TENT50", description: "$50 off any tent.", type: "fixed_amount", amount: 50, minimum: 300, limit: 100, active: true, startsDaysAgo: 60, endsInDays: 25 },
      { code: "SPRING20", description: "Spring launch, 20% off.", type: "percentage", amount: 20, active: false, startsDaysAgo: 5, endsInDays: 40 },
      { code: "BLACKFRIDAY", description: "Black Friday, 25% off sitewide.", type: "percentage", amount: 25, active: false, startsDaysAgo: 15, endsInDays: -11 },
      { code: "SCOUTS", description: "Group discount for scout troops.", type: "percentage", amount: 20, minimum: 200, limit: 40, active: true, startsDaysAgo: 400 }
    ],
    reviewNotes: ["Survived a week of rain in the Boundary Waters.", "The repair promise is the reason I bought it.", "Lighter than it looks."],
    freeShippingOver: 100,
    shipping: 8
  },
  studio: {
    clients: [
      ["Lakeside Outfitters", "https://lakesideoutfitters.example"],
      ["Pine Ridge Scouts", "https://pineridgescouts.example"],
      ["Basecamp Supply Co.", "https://basecampsupply.example"],
      ["The Cabin Shop", "https://thecabinshop.example"],
      ["Granite Peak Guides", "https://granitepeak.example"]
    ],
    services: [
      ["Repairs", "Workshop repairs for anything we've made, and many things we haven't."],
      ["Engraving", "Custom engraving on mugs, stoves and knives."],
      ["Corporate gifting", "Branded gifts for teams of 25 or more."]
    ],
    caseStudies: [
      { title: "Kitting out Pine Ridge Scouts", client: 1, services: [0, 2], sector: "community", summary: "Forty scouts, twelve leaders and one very tight budget.", weeks: 6, results: [["Kit repaired, not replaced", 85, "Share of damaged kit fixed in the first year"]] },
      { title: "Lakeside Outfitters stockist launch", client: 0, services: [2], sector: "hospitality", summary: "Our first stockist outside Minnesota, with a repair drop-off counter in store.", weeks: 8, results: [["Repairs dropped off", 140, "First season"]] }
    ],
    examples: [
      { title: "Granite Peak guide kit", summary: "How we built a guide-tested kit list with Granite Peak, then backed it with a same-week repair service.", client: 4, services: [0, 2], format: "case-study", weeks: 10, tags: "guides, repair, partnerships" },
      { title: "The Cabin Shop pop-up", summary: "A two-week pop-up with live repairs and engraving.", client: 3, services: [1], format: "launch-note", weeks: 2, tags: "pop-up, events" }
    ],
    paragraphs: [
      "We started with a full kit audit: what they had, what was broken and what could be fixed.",
      "A drop-off box in store means customers never have to post their own repairs.",
      "Engraving is done in our workshop on the same day we pack the order."
    ]
  },
  pages: [
    ["Home", "/", "Gear built to be repaired", "Durable outdoor and home goods, with a lifetime repair promise on everything we make."],
    ["Shop", "/shop", "Shop all gear", "Packs, shelter, layers and camp kitchen, all covered by our lifetime repair promise."],
    ["Repair", "/repair", "Lifetime repair promise", "Send us anything we've made and we'll repair it. Start a repair in two minutes."],
    ["Field guides", "/guides", "Field guides", "How to choose, use and look after your gear."],
    ["About", "/about", "About Northline", "From a garage repair workshop to a gear company that still fixes everything it sells."],
    ["Stockists", "/stockists", "Find a stockist", "Shops that stock Northline and take repair drop-offs."],
    ["Corporate gifting", "/gifting", "Corporate gifting", "Engraved gifts and branded kits for teams of 25 or more."],
    ["Contact", "/contact", "Contact us", "Questions about orders, repairs or wholesale."],
    ["Shipping", "/shipping", "Shipping and delivery", "Same-day shipping before 2 pm. Free US shipping over $100."],
    ["Returns", "/returns", "Returns", "Unused items can be returned within 60 days for a full refund."]
  ],
  redirects: [
    ["repairs", "/repair", "301", ""],
    ["warranty", "/repair", "301", "The promise replaced the warranty page."],
    ["shop/ridge-pack", "/shop/ridge-40-pack", "301", "Renamed at launch."],
    ["shop/camp-set", "/shop/camp-kitchen-set", "301", ""],
    ["blog", "/guides", "301", ""],
    ["blog/how-to-pack", "/guides/how-to-pack-for-a-three-day-hike", "301", ""],
    ["wholesale", "/stockists", "308", ""],
    ["gifts", "/gifting", "301", ""],
    ["spring", "https://spring.northline.example", "302", "Points at the spring launch site until launch day."],
    ["tent-sale", "/shop?category=shelter", "302", "Campaign link from the newsletter."],
    ["fb", "/?utm_source=facebook", "302", ""],
    ["ig", "/?utm_source=instagram", "302", ""],
    ["catalog", "/shop", "301", "Old print catalogue link."],
    ["returns-policy", "/returns", "301", ""]
  ],
  messages: {
    contact: [
      "The zip on my Ridge 40 pack has split. How do I send it in for repair?",
      "Do you have the field shell in a women's XS?",
      "My order says delivered but it's not here. Can you help?",
      "Can I swap my down jacket for a larger size?",
      "Is the camp kitchen set compatible with other stoves?"
    ],
    inquiry: [
      "We run an outdoor shop in Bozeman and would like to stock Northline.",
      "Our company would like 60 engraved camp mugs for a team retreat.",
      "We're a guiding company looking for a gear partnership for next season.",
      "Could you quote for 40 Ridge 28 daypacks for a scout troop?"
    ]
  },
  forms: ["contact", "newsletter", "contact", "inquiry", "newsletter"],
  cities: [["Duluth", "US", "55802"], ["Minneapolis", "US", "55401"], ["Madison", "US", "53703"], ["Denver", "US", "80202"], ["Missoula", "US", "59802"], ["Bozeman", "US", "59715"], ["Burlington", "US", "05401"], ["Asheville", "US", "28801"], ["Toronto", "CA", "M5V 2T6"], ["Vancouver", "CA", "V6B 1A1"]],
  sizes: { customers: 90, orders: 190, reviews: 75, submissions: 44, unusedAssets: 6 },
  settingsStatus: "queued_to_publish"
};

export const northlineSpring: BrandKit = {
  workspace: "northline-goods",
  site: "spring-launch",
  name: "Northline Spring",
  domain: "spring.northline.example",
  palette: ["#264653", "#2a9d8f", "#e9c46a"],
  seed: 3202,
  description: "Northline's spring collection: lighter layers, a new colour and the return of the canvas tote. Join the waitlist.",
  twitter: "@northlinegoods",
  locale: "en_US",
  analytics: { provider: "ga4", id: "G-NL4X7Q2M9K", consent: true },
  orderPrefix: "NLS",
  authors: [{ name: "Mateo Ruiz", role: "Product lead", bio: "Mateo designed and tested the spring collection." }],
  categories: [{ name: "Spring collection", description: "Notes on the new collection." }],
  articles: [
    { title: "Designing a lighter shell", excerpt: "We took 90 grams out of the Field shell without losing the pit zips.", category: 0, tags: "spring, design", featured: true },
    { title: "Meet the new colour: Lichen", excerpt: "A soft green-grey that hides trail dirt and matches everything.", category: 0, tags: "spring, colour" },
    { title: "The canvas tote is back", excerpt: "Our most requested product returns, now with an inside zip pocket.", category: 0, tags: "spring, tote" }
  ],
  prose: {
    paragraphs: [
      "Spring is for long days and changeable weather, so every piece in the collection packs small and dries fast.",
      "We asked our repair workshop which parts fail first and designed those out.",
      "The new colour came from a winter's worth of photos of lichen on granite."
    ],
    headings: ["What's new", "Why it matters", "When it lands"],
    bullets: ["90 g lighter", "New Lichen colour", "Inside zip pocket", "Same lifetime repair promise"],
    quotes: ["Lighter, not flimsier."]
  },
  faqs: [
    ["general", "When does the spring collection launch?", "On the first day of spring. Waitlist members get a 48-hour head start."],
    ["general", "Will there be a launch discount?", "Waitlist members get 20% off for the first 48 hours."],
    ["products", "Is the new shell compatible with the old trousers?", "Yes, the hem and zips match."],
    ["shipping", "Can I pre-order?", "Pre-orders open a week before launch for waitlist members."],
    ["general", "Can I visit the launch event?", "Yes: the Duluth workshop opens late on launch day. Sign up below."]
  ],
  testimonials: [
    ["Mateo Ruiz", "Product lead, Northline", "The lightest shell we've ever made, and still fully repairable.", 5],
    ["Wren Kowalski", "Field tester", "Tested it through a wet April. Dry, light and the pit zips are huge.", 5],
    ["Dalia Petrova", "Field tester", "The Lichen colour is even better in person.", 4]
  ],
  pages: [
    ["Launch", "/", "Spring is coming to Northline", "Lighter layers, a new colour and the canvas tote. Join the waitlist for early access."],
    ["Waitlist", "/waitlist", "Join the waitlist", "Get 48 hours of early access and 20% off at launch."],
    ["Launch event", "/event", "Launch evening at the workshop", "Join us at the Duluth workshop on launch day for repairs, drinks and a first look."]
  ],
  redirects: [
    ["join", "/waitlist", "302", "Short link on posters."],
    ["shop", "https://northline.example/shop", "302", "Until the collection is live."]
  ],
  messages: {
    contact: ["Will the spring shell come in tall sizes?"],
    inquiry: ["We'd like to feature the spring collection in our gear guide. Can we get samples?", "Can our shop host a launch-night repair session?"]
  },
  forms: ["newsletter", "newsletter", "newsletter", "newsletter", "inquiry", "newsletter", "contact"],
  cities: [["Duluth", "US", "55802"]],
  sizes: { customers: 0, orders: 0, reviews: 0, submissions: 64, unusedAssets: 3 },
  settingsStatus: "published"
};

export const brandKits: BrandKit[] = [cedarMain, cedarJournal, fieldworkMain, northlineMain, northlineSpring];
