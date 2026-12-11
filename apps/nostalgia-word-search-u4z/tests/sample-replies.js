/*
 * Replies as a chat model writes them, for the tests: the asked-for format, and made-up ones that
 * fill any number of puzzle slots with real-looking word lists.
 */
'use strict';

// Words people remember; none hides inside another, so every list stays usable.
const POOL = ('JUKEBOX|SOCK HOP|POODLE SKIRT|SADDLE SHOES|BOBBY SOCKS|DOO WOP|BANDSTAND|TURNTABLE|MILKSHAKE|CHAPERONE|HAND JIVE|BUNNY HOP|CROONER|' +
  'TRANSISTOR|DRIVE IN|POPCORN|MATINEE|CARTOON|NEWSREEL|USHER|TICKET|WESTERN|MUSICAL|HULA HOOP|YO YO|FRISBEE|SLINKY|MARBLES|JACKS|' +
  'HOPSCOTCH|PEDAL CAR|ROLLER SKATE|KITE|COMIC BOOK|SODA FOUNTAIN|MALT|ROOT BEER|DINER|SUNDAE|BANANA SPLIT|PIE|MEATLOAF|CASSEROLE|' +
  'JELLO MOLD|TV DINNER|PERCOLATOR|ICEBOX|RADIO SHOW|ANTENNA|CONSOLE|LAMPLIGHT|PARLOR|DOILY|RECLINER|WASHBOARD|CLOTHESLINE|' +
  'TAILFINS|CHROME|CONVERTIBLE|GAS PUMP|ROAD MAP|STATION WAGON|HUBCAP|CARHOP|MOTEL|PICNIC|LEMONADE|SPRINKLER|ICE CREAM|' +
  'PENNY CANDY|BUBBLE GUM|LICORICE|TAFFY|GUMDROP|PEPPERMINT|BALLGAME|BLEACHERS|PENNANT|SCOREBOARD|BOWLING|CHECKERS|' +
  'CROQUET|HORSESHOES|BINGO|CHALKBOARD|LUNCHBOX|RECESS|SATCHEL|INKWELL|SPELLING BEE|HALL PASS|POSTMAN|MILKMAN|PARADE|' +
  'FIREWORKS|BIRTHDAY|BALLOONS|STREAMERS|BONFIRE|SLEDDING|SNOWMAN|MITTENS|EARMUFFS|RAINCOAT|GALOSHES|PIGTAILS|BEEHIVE|' +
  'CREW CUT|PONYTAIL|CARDIGAN|BOWTIE|FEDORA|PEARLS|GLOVES|HANDBAG|STILETTO|LOAFERS').split('|');

function words(i, n) {
  const out = [];
  for (let k = 0; k < n; k++) out.push(POOL[(i * 7 + k * 3) % POOL.length]);
  return [...new Set(out)];
}

// One reply that fills the given slots (as listed by the prompt): PUZZLE, TITLE, REMEMBER, WORDS.
function fakeReply(slots, wordsPer, seed) {
  return '```\n' + slots.map((s, i) => [
    'PUZZLE: ' + s.group,
    'TITLE: ' + s.theme.title.split(' ')[0] + ' Memories ' + (seed || 0) + '-' + i,
    'REMEMBER: Remember when the whole street came out to play after supper? The porch lights came on one by one, and somebody always had a radio playing softly.',
    'WORDS: ' + words((seed || 0) * 31 + i, wordsPer + 5).join(', ')
  ].join('\n')).join('\n\n') + '\n```';
}

function fakeEras(decades) {
  return decades.map((d) => {
    const y = +d.slice(0, 4);
    return ['DECADE: ' + d, 'INTRO:', 'The ' + d + ' were a time of new sounds and bright colors, and families gathered around the radio and the television set every evening.',
      'You remember the songs, the cars and the corner store, and the friends you shared them with.', 'AT A GLANCE:']
      .concat([0, 1, 2, 3, 4, 5, 6, 7].map((k) => '- ' + (y + k) + ': A happy moment that everyone talked about that year.'))
      .concat(['DID YOU KNOW:', '- A fun fact about everyday life.', '- Another fun fact about the decade.', '- A third fun fact that makes people smile.', '- A fourth fun fact.'])
      .concat(['MEMORY PROMPTS:', '- What was your favorite song on the radio?', '- Where did you go on Saturday nights?', '- What was the first car you rode in?', '- Which toy did you want most?'])
      .join('\n');
  }).join('\n\n');
}

const EXTRAS = '```\nWELCOME:\nWelcome to a gentle trip back in time.\n\nEvery puzzle starts with a little memory, and the hidden words bring back the songs, shows and treats you loved.\n\nShare the stories with family and friends.\n\nBACK COVER:\nTake a trip down memory lane with puzzles from the decades you loved.\n```';

// The asked-for format, with the chat formatting a real reply has around it.
const CLEAN = 'Here are your puzzles!\n\n```\nPUZZLE: 1950s – Music & Dance\n**TITLE:** Sock Hop Saturday\nREMEMBER: Remember when the gym lights dimmed and the jukebox started? You wore your best saddle shoes.\nWORDS: JUKEBOX, SOCK HOP, POODLE SKIRT, SADDLE SHOES, BOBBY SOCKS, DOO WOP, BANDSTAND, TURNTABLE, MILKSHAKE, CHAPERONE, HAND JIVE, BUNNY HOP, CROONER, SLOW DANCE, PROM, RECORD PLAYER, HIT PARADE, DANCE CARD, CORSAGE, SPOTLIGHT\n\nPUZZLE: 1950s – At the Movies\nTITLE: Saturday at the Drive-In\nREMEMBER: Remember when the whole family piled into the car in pajamas?\nWORDS:\n1. Drive In\n2. Popcorn\n3. Matinee\n4. Cartoon\n5. Newsreel\n6. Usher\n7. Ticket\n8. Western\n9. Musical\n10. Speaker\n11. Snack Bar\n12. Intermission\n13. Double Feature\n14. Projector\n15. Marquee\n16. Hot Dog\n17. Back Seat\n18. Starlight\n19. Concession\n20. Screen\n```\nEnjoy!';

module.exports = { POOL, words, fakeReply, fakeEras, EXTRAS, CLEAN };
