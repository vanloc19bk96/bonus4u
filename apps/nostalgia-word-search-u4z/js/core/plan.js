/*
 * The book plan: which decades the book visits, which themes each decade has, how many puzzles a
 * theme gets, the grid and the readers. The book is organized like the bestselling nostalgia word
 * search books on Amazon: one part per decade, each puzzle on its own page with a short
 * "Remember when..." memory above the grid, and the solutions at the back.
 *
 * A puzzle slot is one puzzle of one theme in one decade; its id is "<decade>-<theme>-<n>" (for
 * example "1950s-music-2") and never changes, so puzzles already written stay with their slot when
 * decades or themes are added or removed.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};

  // nick: the decade's nickname on its opener page; about: what the AI should think of first.
  var DECADES = [
    { id: '1940s', year: 1940, short: "'40s", nick: 'Big Bands & the Home Front', about: 'big bands, radio shows, Hollywood’s golden age, ration books and victory gardens' },
    { id: '1950s', year: 1950, short: "'50s", nick: 'Rock ’n’ Roll & Sock Hops', about: 'rock and roll, drive-ins, diners, sock hops, early television and new suburbs' },
    { id: '1960s', year: 1960, short: "'60s", nick: 'Moonshots & Flower Power', about: 'the British Invasion, Motown, the space race, flower power and color TV' },
    { id: '1970s', year: 1970, short: "'70s", nick: 'Disco, Denim & Eight-Tracks', about: 'disco, bell-bottoms, eight-track tapes, blockbusters, muscle cars and roller skates' },
    { id: '1980s', year: 1980, short: "'80s", nick: 'Arcades, Big Hair & Mixtapes', about: 'arcade games, music videos, big hair, Walkmans, mixtapes and home video' },
    { id: '1990s', year: 1990, short: "'90s", nick: 'Dial-Up, Sitcoms & Boy Bands', about: 'sitcoms, boy bands, grunge, dial-up internet, pagers and video game consoles' },
    { id: '2000s', year: 2000, short: "'00s", nick: 'Flip Phones & Pop Princesses', about: 'flip phones, MP3 players, reality TV, pop princesses and the first social networks' }
  ];
  var DEFAULT_DECADES = ['1950s', '1960s', '1970s', '1980s', '1990s'];

  // The themes. guide: what the words are about; keys: words that name the theme in a chat model's heading.
  var THEMES = [
    { id: 'music', title: 'Music & Dance', sub: 'Singers, bands, hits and dance crazes', guide: 'music: singers, bands, hit songs, instruments, dance crazes and how people listened', keys: 'music song songs singer singers band bands dance dancing hits records radio jukebox' },
    { id: 'movies', title: 'At the Movies', sub: 'Films, stars and the drive-in', guide: 'movies: hit films, movie stars, famous characters, cartoons and going to the movies', keys: 'movie movies film films cinema screen hollywood stars drive' },
    { id: 'tv', title: 'TV & Radio', sub: 'Favorite shows, hosts and characters', guide: 'television and radio: favorite shows, hosts, characters and catchphrases', keys: 'tv television radio shows sitcom sitcoms' },
    { id: 'toys', title: 'Toys & Games', sub: 'What everyone played with', guide: 'toys and games: the toys children wanted, board games, outdoor games and fads', keys: 'toys toy games game fads playtime play' },
    { id: 'fashion', title: 'Fashion & Hairstyles', sub: 'Clothes, shoes and the looks of the day', guide: 'fashion: clothes, shoes, hairstyles, makeup and accessories', keys: 'fashion style styles clothes hair hairstyles' },
    { id: 'food', title: 'Food & Treats', sub: 'Snacks, candy, sodas and diners', guide: 'food and drink: snacks, candy, cereals, sodas, family recipes, kitchen habits and diners', keys: 'food drink drinks snacks kitchen candy diner diners treats eats' },
    { id: 'home', title: 'Around the House', sub: 'Rooms, appliances and chores', guide: 'home life: furniture, appliances, decor, chores and the things in every home', keys: 'house home household rooms chores everyday' },
    { id: 'school', title: 'School Days', sub: 'Classrooms, lunch boxes and recess', guide: 'school days: classrooms, supplies, subjects, lunch boxes, recess and school events', keys: 'school class classroom recess' },
    { id: 'cars', title: 'Cars & Road Trips', sub: 'Car models, gas stations and vacations', guide: 'cars and travel: car models, car parts, gas stations, road trips and vacations', keys: 'cars car travel road trips vacations driving' },
    { id: 'tech', title: 'Gadgets & Inventions', sub: 'New things that changed everyday life', guide: 'gadgets and inventions: appliances, electronics and new things that changed everyday life', keys: 'gadgets gadget inventions invention technology tech' },
    { id: 'sports', title: 'Sports & Pastimes', sub: 'Athletes, teams and weekend hobbies', guide: 'sports and pastimes: athletes, teams, games and the hobbies people loved', keys: 'sports sport athletes pastimes hobbies' },
    { id: 'holidays', title: 'Holidays & Celebrations', sub: 'Birthdays, holidays and family gatherings', guide: 'holidays and celebrations: birthdays, holidays, weddings, parties and family traditions', keys: 'holidays holiday celebrations celebration parties party' },
    { id: 'summer', title: 'Summertime Fun', sub: 'Beaches, camps and long summer days', guide: 'summertime: beaches, pools, summer camp, picnics, ice cream trucks and long summer evenings', keys: 'summer summertime beach outdoors' },
    { id: 'town', title: 'Main Street', sub: 'Shops, brands and the neighborhood', guide: 'the neighborhood: main street shops, famous brands, the five-and-dime, the soda fountain and the people in town', keys: 'main street shops shopping town neighborhood brands stores' },
    { id: 'slang', title: 'Slang & Sayings', sub: 'The words everyone was saying', guide: 'slang and sayings: words and short phrases that were popular then', keys: 'slang sayings words phrases lingo expressions' }
  ];
  var DEFAULT_THEMES = ['music', 'movies', 'tv', 'toys', 'food'];

  var AUDIENCES = [
    { id: 'seniors', label: 'Seniors', hint: 'Familiar words that bring back happy memories', who: 'seniors and older adults who lived through these years, some of them in care homes or memory groups: the words should feel familiar and bring back happy memories', words: 'Seniors' },
    { id: 'boomers', label: 'Adults who lived it', hint: 'Baby boomers and Gen X: classics and deep cuts', who: 'adults who grew up in these decades: mix the classics everyone knows with a few deep cuts', words: 'Adults' },
    { id: 'family', label: 'The whole family', hint: 'Grandparents and grandkids search together', who: 'whole families: grandparents who remember these years and grandchildren who do not, so most words should be easy to read and talk about', words: 'the Whole Family' }
  ];

  var COUNTRIES = [
    { id: 'us', label: 'United States', where: 'the United States', spelling: 'American', adj: 'American' },
    { id: 'uk', label: 'United Kingdom', where: 'the United Kingdom', spelling: 'British', adj: 'British' },
    { id: 'ca', label: 'Canada', where: 'Canada', spelling: 'Canadian', adj: 'Canadian' },
    { id: 'au', label: 'Australia', where: 'Australia', spelling: 'Australian', adj: 'Australian' },
    { id: 'world', label: 'Anywhere (worldwide mix)', where: '', spelling: 'American', adj: '' }
  ];

  var NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  var PER_THEME = [1, 2, 3, 4, 5, 6];
  var MIN_PER = 1, MAX_PER = 8;
  // Total puzzles to aim for; 0 means the user picks the puzzles per theme.
  var TARGETS = [25, 30, 40, 50, 60, 75, 80, 100, 120, 150, 200];
  var WORDS = [10, 12, 14, 15, 16, 18, 20, 24];
  var SIZES = [12, 13, 14, 15, 16, 17, 18, 20];
  var SPARE = 5;     // extra words asked for, so the app can leave out the ones that do not fit

  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }
  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function country(id) { return byId(COUNTRIES, id); }
  function audience(id) { return byId(AUDIENCES, id); }
  function decade(id) { return find(DECADES, id); }
  function theme(id) { return find(THEMES, id); }

  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  // Upper case that keeps decades readable: "the 1950s" -> "THE 1950s", "'80s" -> "'80s".
  function upper(s) { return String(s == null ? '' : s).toUpperCase().replace(/(\d)S\b/g, '$1s'); }

  // The decades of the book, oldest first, as { id, year, title, short, nick, about, n }.
  function decades(project) {
    var ids = project.plan.decades || [];
    return DECADES.filter(function (d) { return ids.indexOf(d.id) !== -1; }).map(function (d, i) {
      return Object.assign({ title: 'The ' + d.id, n: i + 1 }, d);
    });
  }

  function themes(project) {
    var ids = project.plan.themes || [];
    return THEMES.filter(function (t) { return ids.indexOf(t.id) !== -1; });
  }

  /*
   * Every puzzle slot in reading order: { id, decade, theme, k (1.. inside its theme), no (1.. in the
   * book), full ("1950s – Music & Dance 2"), group ("1950s – Music & Dance") }.
   */
  function slots(project) {
    var ts = themes(project), per = project.plan.perTheme, out = [];
    decades(project).forEach(function (d) {
      ts.forEach(function (t) {
        for (var k = 1; k <= per; k++) {
          var group = d.id + ' – ' + t.title;
          out.push({ id: d.id + '-' + t.id + '-' + k, decade: d, theme: t, k: k, group: group, full: per > 1 ? group + ' ' + k : group });
        }
      });
    });
    out.forEach(function (s, i) { s.no = i + 1; });
    return out;
  }
  function slotsOf(project, decadeId) { return slots(project).filter(function (s) { return s.decade.id === decadeId; }); }

  function puzzleCount(project) { return decades(project).length * themes(project).length * project.plan.perTheme; }

  /*
   * With a total to aim for, every theme gets the same number of puzzles: the total divided by the
   * themes, rounded up so the book never has fewer than asked (100 over 25 themes -> 4 each,
   * 100 over 30 -> 4 each = 120). Called whenever decades or themes change.
   */
  function applyTarget(project) {
    var pl = project.plan, n = decades(project).length * themes(project).length;
    if (pl.target > 0 && n) pl.perTheme = CX.util.clamp(Math.ceil(pl.target / n), MIN_PER, MAX_PER);
    return pl.perTheme;
  }
  function targetInfo(project) {
    var pl = project.plan, n = decades(project).length * themes(project).length, total = n * pl.perTheme;
    return { groups: n, per: pl.perTheme, total: total, target: pl.target, short: pl.target > 0 && total < pl.target, over: pl.target > 0 && total > pl.target };
  }

  // A round number for titles: 50, 100, 120 ... never more than the book has.
  function roundCount(n) {
    if (n >= 100) return Math.floor(n / 10) * 10;
    if (n >= 20) return Math.floor(n / 5) * 5;
    return n;
  }

  // "the 1950s to the 1990s", "the 1980s", "the 1950s and 1960s"
  function span(project) {
    var ds = decades(project);
    if (!ds.length) return 'the good old days';
    if (ds.length === 1) return 'the ' + ds[0].id;
    if (ds.length === 2) return 'the ' + ds[0].id + ' and ' + ds[1].id;
    return 'the ' + ds[0].id + ' to the ' + ds[ds.length - 1].id;
  }
  // "1950s–1990s" for the cover and the title page, or the one decade.
  function range(project) {
    var ds = decades(project);
    if (!ds.length) return '';
    return ds.length === 1 ? ds[0].id : ds[0].id + '–' + ds[ds.length - 1].id;
  }

  function titleIdeas(project) {
    var ds = decades(project), a = project.book.audience;
    var lp = project.book.print === 'xl' ? 'Large Print ' : '';
    if (ds.length === 1) {
      return [lp + ds[0].id + ' Word Search', 'Remember the ' + ds[0].id + '? A Word Search Book', 'Totally ' + ds[0].id + ' Word Search', 'Back to the ' + ds[0].id + ' Word Search'];
    }
    var who = a === 'seniors' ? ' for Seniors' : a === 'family' ? ' for the Whole Family' : ' for Adults';
    return [
      lp + 'Nostalgia Word Search' + who,
      'Remember When? Nostalgia Word Search',
      'Memory Lane Word Search' + who,
      'Back in the Day Word Search'
    ];
  }

  function subtitleIdea(project) {
    var n = roundCount(puzzleCount(project)), ds = decades(project);
    var from = ds.length > 1 ? ' from ' + span(project) : ds.length ? ' About the ' + ds[0].id : '';
    var lp = project.book.print === 'xl' ? 'Large-Print ' : '';
    return (n ? n + ' ' : '') + 'Fun ' + lp + 'Puzzles' + from + ', with Memories to Share and Solutions';
  }

  function bookTitle(project) { return clean(project.book.title) || titleIdeas(project)[0]; }
  function bookSubtitle(project) { return clean(project.book.subtitle) || subtitleIdea(project); }

  // The big word on the cover: typed by the user, else NOSTALGIA (or the one decade).
  function heroIdea(project) {
    var ds = decades(project);
    return ds.length === 1 ? ds[0].id : 'NOSTALGIA';
  }
  function hero(project) { return upper(clean(project.book.hero)) || upper(heroIdea(project)); }

  function newProject() {
    return {
      v: 1,
      app: 'nostalgia-word-search',
      seed: CX.util.randomSeed(),
      book: { audience: 'seniors', country: 'us', title: '', subtitle: '', hero: '', author: '', trim: '8.5x11', paper: 'white', print: 'xl' },
      plan: { decades: DEFAULT_DECADES.slice(), themes: DEFAULT_THEMES.slice(), target: 100, perTheme: 4, words: 15, size: 15, level: 'medium' },
      extras: { eras: true, memories: true, belongs: true },
      // slot id -> { t: title, m: "Remember when..." text, w: [words as written, in the AI's order], x: grid shuffles }
      puzzles: {},
      eras: {},               // decade id -> { intro: [paragraphs], timeline: ['1955|Disneyland opens'], facts: [], memories: [] }
      ai: { welcome: [], blurb: '' },
      cover: { design: 'lettergrid', palette: '' }   // palette '': the template's own colors
    };
  }

  function strings(a) { return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x.trim(); }) : []; }

  // Fills in anything an older or hand-edited project file is missing.
  function normalize(p) {
    var d = newProject();
    p = p && typeof p === 'object' ? p : {};
    var out = { v: 1, app: d.app, seed: typeof p.seed === 'string' && p.seed ? p.seed : d.seed };
    ['book', 'plan', 'extras', 'ai', 'cover'].forEach(function (k) {
      out[k] = Object.assign({}, d[k], p[k] && typeof p[k] === 'object' && !Array.isArray(p[k]) ? p[k] : {});
    });
    var pz = p.puzzles && typeof p.puzzles === 'object' && !Array.isArray(p.puzzles) ? p.puzzles : {};
    out.puzzles = {};
    Object.keys(pz).forEach(function (k) {
      var m = /^(\d{4}s)-([a-z]+)-(\d{1,2})$/.exec(k), z = pz[k];
      if (!m || !decade(m[1]) || !theme(m[2]) || !z || typeof z !== 'object' || typeof z.t !== 'string') return;
      out.puzzles[k] = { t: z.t, m: typeof z.m === 'string' ? z.m : '', w: strings(z.w).slice(0, 40), x: Math.max(0, Math.floor(+z.x) || 0) };
    });
    var eras = p.eras && typeof p.eras === 'object' && !Array.isArray(p.eras) ? p.eras : {};
    out.eras = {};
    Object.keys(eras).forEach(function (k) {
      if (!decade(k) || !eras[k] || typeof eras[k] !== 'object') return;
      out.eras[k] = { intro: strings(eras[k].intro), timeline: strings(eras[k].timeline), facts: strings(eras[k].facts), memories: strings(eras[k].memories) };
    });
    var b = out.book;
    if (!AUDIENCES.some(function (a) { return a.id === b.audience; })) b.audience = d.book.audience;
    if (!COUNTRIES.some(function (c) { return c.id === b.country; })) b.country = d.book.country;
    if (!CX.kdp.TRIMS.some(function (t) { return t.id === b.trim; })) b.trim = d.book.trim;
    if (!CX.kdp.PAPERS.some(function (x) { return x.id === b.paper; })) b.paper = d.book.paper;
    if (['regular', 'large', 'xl'].indexOf(b.print) === -1) b.print = d.book.print;
    ['title', 'subtitle', 'hero', 'author'].forEach(function (k) { if (typeof b[k] !== 'string') b[k] = ''; });
    var pl = out.plan;
    pl.decades = Array.isArray(pl.decades) ? DECADES.map(function (x) { return x.id; }).filter(function (id) { return pl.decades.indexOf(id) !== -1; }) : DEFAULT_DECADES.slice();
    pl.themes = Array.isArray(pl.themes) ? THEMES.map(function (x) { return x.id; }).filter(function (id) { return pl.themes.indexOf(id) !== -1; }) : DEFAULT_THEMES.slice();
    pl.perTheme = CX.util.clamp(Math.round(+pl.perTheme) || 2, MIN_PER, MAX_PER);
    pl.target = TARGETS.indexOf(+pl.target) !== -1 ? +pl.target : 0;
    pl.words = WORDS.indexOf(+pl.words) !== -1 ? +pl.words : d.plan.words;
    pl.size = SIZES.indexOf(+pl.size) !== -1 ? +pl.size : d.plan.size;
    if (!CX.grid.LEVELS[pl.level]) pl.level = d.plan.level;
    Object.keys(pl).forEach(function (k) { if (!(k in d.plan)) delete pl[k]; });
    applyTarget(out);
    ['eras', 'memories', 'belongs'].forEach(function (k) { out.extras[k] = !!out.extras[k]; });
    Object.keys(out.extras).forEach(function (k) { if (!(k in d.extras)) delete out.extras[k]; });
    out.ai.welcome = strings(out.ai.welcome);
    if (typeof out.ai.blurb !== 'string') out.ai.blurb = '';
    Object.keys(out.ai).forEach(function (k) { if (!(k in d.ai)) delete out.ai[k]; });
    if (typeof out.cover.design !== 'string') out.cover.design = d.cover.design;
    if (typeof out.cover.palette !== 'string') out.cover.palette = '';
    return out;
  }

  CX.plan = {
    DECADES: DECADES, THEMES: THEMES, AUDIENCES: AUDIENCES, COUNTRIES: COUNTRIES, DEFAULT_DECADES: DEFAULT_DECADES, DEFAULT_THEMES: DEFAULT_THEMES,
    NUM: NUM, PER_THEME: PER_THEME, TARGETS: TARGETS, WORDS: WORDS, SIZES: SIZES, SPARE: SPARE, MIN_PER: MIN_PER, MAX_PER: MAX_PER,
    applyTarget: applyTarget, targetInfo: targetInfo,
    country: country, audience: audience, decade: decade, theme: theme, upper: upper,
    decades: decades, themes: themes, slots: slots, slotsOf: slotsOf, puzzleCount: puzzleCount, roundCount: roundCount, span: span, range: range,
    titleIdeas: titleIdeas, subtitleIdea: subtitleIdea, bookTitle: bookTitle, bookSubtitle: bookSubtitle, heroIdea: heroIdea, hero: hero,
    newProject: newProject, normalize: normalize
  };
})(typeof window !== 'undefined' ? window : globalThis);
