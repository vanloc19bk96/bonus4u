/*
 * The app's own quote library: [text, author, work, theme]. Famous lines from public-domain
 * sources: classic novels, poems and plays, American speeches and documents, and the King James
 * Bible. Lines often credited to famous people but not theirs are left out. The author (and the
 * work) make the key of the puzzle, so every line keeps both.
 * tools/check-library.js builds every quote and lists the ones that make no puzzle.
 */
(function (root) {
  'use strict';
  var CX = root.CX = root.CX || {};
  var QUOTES = [
    // ---- added after the first sample book: longer quotes for medium and hard puzzles ----
    ["A tart temper never mellows with age, and a sharp tongue is the only edged tool that grows keener with constant use.", "Washington Irving", "Rip Van Winkle", "literature"],
    ["Mankind was my business. The common welfare was my business; charity, mercy, forbearance, and benevolence, were, all, my business.", "Charles Dickens", "A Christmas Carol", "literature"],
    ["I have always thought of Christmas time, when it has come round... as a good time; a kind, forgiving, charitable, pleasant time.", "Charles Dickens", "A Christmas Carol", "christmas"],
    ["I want my daughters to be beautiful, accomplished, and good; to be admired, loved, and respected; to have a happy youth.", "Louisa May Alcott", "Little Women", "literature"],
    ["Sweet are the uses of adversity, which, like the toad, ugly and venomous, wears yet a precious jewel in his head.", "William Shakespeare", "As You Like It", "shakespeare"],
    ["The man who goes alone can start today; but he who travels with another must wait till that other is ready.", "Henry David Thoreau", "Walden", "wisdom"],
    ["My heart leaps up when I behold a rainbow in the sky: so was it when my life began; so is it now I am a man.", "William Wordsworth", "My Heart Leaps Up", "poetry"],
    ["I went to the woods because I wished to live deliberately, to front only the essential facts of life.", "Henry David Thoreau", "Walden", "wisdom"],
    ["If you can talk with crowds and keep your virtue, or walk with Kings, nor lose the common touch.", "Rudyard Kipling", "If", "poetry"],
    ["There are two ways of spreading light: to be the candle or the mirror that reflects it.", "Edith Wharton", "Vesalius in Zante", "poetry"],
    ["Every artist dips his brush in his own soul, and paints his own nature into his pictures.", "Henry Ward Beecher", "Proverbs from Plymouth Pulpit", "wisdom"],
    ["The Mole had been working very hard all the morning, spring-cleaning his little home.", "Kenneth Grahame", "The Wind in the Willows", "children"],
    ["\"Will you walk into my parlour?\" said the Spider to the Fly.", "Mary Howitt", "The Spider and the Fly", "children"],
    ["In the presence of nature, a wild delight runs through the man, in spite of real sorrows.", "Ralph Waldo Emerson", "Nature", "wisdom"],
    ["The growing good of the world is partly dependent on unhistoric acts.", "George Eliot", "Middlemarch", "literature"],
    ["I love every thing that's old; old friends, old times, old manners, old books, old wine.", "Oliver Goldsmith", "She Stoops to Conquer", "literature"],
    ["Far and away the best prize that life offers is the chance to work hard at work worth doing.", "Theodore Roosevelt", "Labor Day Address", "inspiring"],
    // ---- novels and stories ----
    ["The person, be it gentleman or lady, who has not pleasure in a good novel, must be intolerably stupid.", "Jane Austen", "Northanger Abbey", "literature"],
    ["I will honour Christmas in my heart, and try to keep it all the year.", "Charles Dickens", "A Christmas Carol", "christmas"],
    ["You see, but you do not observe. The distinction is clear.", "Arthur Conan Doyle", "A Scandal in Bohemia", "literature"],
    ["To travel hopefully is a better thing than to arrive, and the true success is to labour.", "Robert Louis Stevenson", "El Dorado", "inspiring"],
    ["If you look the right way, you can see that the whole world is a garden.", "Frances Hodgson Burnett", "The Secret Garden", "children"],

    // ---- essays and thinkers ----
    ["I had three chairs in my house; one for solitude, two for friendship, three for society.", "Henry David Thoreau", "Walden", "wisdom"],
    ["Heaven is under our feet as well as over our heads.", "Henry David Thoreau", "Walden", "wisdom"],
    ["A foolish consistency is the hobgoblin of little minds, adored by little statesmen and philosophers and divines.", "Ralph Waldo Emerson", "Self-Reliance", "wisdom"],
    ["Nothing can bring you peace but yourself. Nothing can bring you peace but the triumph of principles.", "Ralph Waldo Emerson", "Self-Reliance", "inspiring"],
    ["Adopt the pace of nature: her secret is patience.", "Ralph Waldo Emerson", "Education", "wisdom"],
    ["Nothing great was ever achieved without enthusiasm.", "Ralph Waldo Emerson", "Circles", "inspiring"],

    // ---- Benjamin Franklin, Poor Richard's Almanack ----

    // ---- American history ----
    ["Labor to keep alive in your breast that little spark of celestial fire called conscience.", "George Washington", "Rules of Civility", "history"],
    ["O beautiful for spacious skies, for amber waves of grain, for purple mountain majesties above the fruited plain!", "Katharine Lee Bates", "America the Beautiful", "history"],
    ["Listen, my children, and you shall hear of the midnight ride of Paul Revere.", "Henry Wadsworth Longfellow", "Paul Revere's Ride", "history"],

    // ---- poetry ----
    ["Into each life some rain must fall, some days must be dark and dreary.", "Henry Wadsworth Longfellow", "The Rainy Day", "poetry"],
    ["The world is too much with us; late and soon, getting and spending, we lay waste our powers.", "William Wordsworth", "The World Is Too Much with Us", "poetry"],
    ["To strive, to seek, to find, and not to yield.", "Alfred Tennyson", "Ulysses", "poetry"],
    ["If you can keep your head when all about you are losing theirs and blaming it on you.", "Rudyard Kipling", "If", "poetry"],
    ["She walks in beauty, like the night of cloudless climes and starry skies.", "Lord Byron", "She Walks in Beauty", "poetry"],
    ["I think that I shall never see a poem lovely as a tree.", "Joyce Kilmer", "Trees", "poetry"],

    // ---- William Shakespeare ----
    ["We are such stuff as dreams are made on, and our little life is rounded with a sleep.", "William Shakespeare", "The Tempest", "shakespeare"],
    ["Our doubts are traitors, and make us lose the good we oft might win, by fearing to attempt.", "William Shakespeare", "Measure for Measure", "shakespeare"],

    // ---- Aesop ----
    ["Little friends may prove great friends.", "Aesop", "The Lion and the Mouse", "wisdom"],
    ["It is easy to despise what you cannot get.", "Aesop", "The Fox and the Grapes", "wisdom"],

    // ---- Christmas ----
    ["'Twas the night before Christmas, when all through the house not a creature was stirring, not even a mouse.", "Clement Clarke Moore", "A Visit from St. Nicholas", "christmas"],

    // ---- the King James Bible ----
    ["The LORD is my shepherd; I shall not want. He maketh me to lie down in green pastures: he leadeth me beside the still waters.", "Psalm 23:1-2", "King James Bible", "faith"],
    ["Charity suffereth long, and is kind; charity envieth not; charity vaunteth not itself, is not puffed up.", "1 Corinthians 13:4", "King James Bible", "faith"],
    ["And now abideth faith, hope, charity, these three; but the greatest of these is charity.", "1 Corinthians 13:13", "King James Bible", "faith"],
    ["Come unto me, all ye that labour and are heavy laden, and I will give you rest.", "Matthew 11:28", "King James Bible", "faith"],
    ["Hatred stirreth up strifes: but love covereth all sins.", "Proverbs 10:12", "King James Bible", "faith"],
    ["Who can find a virtuous woman? for her price is far above rubies.", "Proverbs 31:10", "King James Bible", "faith"],
    ["Let the words of my mouth, and the meditation of my heart, be acceptable in thy sight, O LORD, my strength, and my redeemer.", "Psalm 19:14", "King James Bible", "faith"],
    ["Make a joyful noise unto the LORD, all ye lands. Serve the LORD with gladness: come before his presence with singing.", "Psalm 100:1-2", "King James Bible", "faith"],
    ["Enter into his gates with thanksgiving, and into his courts with praise: be thankful unto him, and bless his name.", "Psalm 100:4", "King James Bible", "faith"],
    ["So teach us to number our days, that we may apply our hearts unto wisdom.", "Psalm 90:12", "King James Bible", "faith"],
    ["For unto us a child is born, unto us a son is given: and the government shall be upon his shoulder.", "Isaiah 9:6", "King James Bible", "faith"],
    ["Casting all your care upon him; for he careth for you.", "1 Peter 5:7", "King James Bible", "faith"],
    ["Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.", "Philippians 4:6", "King James Bible", "faith"],

    // ---- more classics ----
    ["Wrinkles should merely indicate where smiles have been.", "Mark Twain", "Following the Equator", "wisdom"],
    ["Rather than love, than money, than fame, give me truth.", "Henry David Thoreau", "Walden", "wisdom"],
    ["I never found the companion that was so companionable as solitude.", "Henry David Thoreau", "Walden", "wisdom"],
    ["Let us, then, be up and doing, with a heart for any fate; still achieving, still pursuing, learn to labor and to wait.", "Henry Wadsworth Longfellow", "A Psalm of Life", "poetry"],
    ["I heard the bells on Christmas Day their old, familiar carols play, and wild and sweet the words repeat of peace on earth, good will to men!", "Henry Wadsworth Longfellow", "Christmas Bells", "christmas"],
    ["Where we love is home, home that our feet may leave, but not our hearts.", "Oliver Wendell Holmes", "Homesick in Heaven", "poetry"],
    ["Everything's got a moral, if only you can find it.", "Lewis Carroll", "Alice's Adventures in Wonderland", "children"],
    ["Love is the only thing that we can carry with us when we go.", "Louisa May Alcott", "Little Women", "children"],
    // ---- second batch ----
    ["The LORD is my shepherd; I shall not want.", "Psalm 23:1", "King James Bible", "faith"],
    ["Every way of a man is right in his own eyes: but the LORD pondereth the hearts.", "Proverbs 21:2", "King James Bible", "faith"],
    ["Open rebuke is better than secret love.", "Proverbs 27:5", "King James Bible", "faith"],
    ["For unto us a child is born, unto us a son is given.", "Isaiah 9:6", "King James Bible", "christmas"],
    ["Where two or three are gathered together in my name, there am I in the midst of them.", "Matthew 18:20", "King James Bible", "faith"],
    ["For all have sinned, and come short of the glory of God.", "Romans 3:23", "King James Bible", "faith"],
    ["And let us not be weary in well doing: for in due season we shall reap, if we faint not.", "Galatians 6:9", "King James Bible", "faith"],
    ["Be ye angry, and sin not: let not the sun go down upon your wrath.", "Ephesians 4:26", "King James Bible", "faith"],
    ["And the peace of God, which passeth all understanding, shall keep your hearts and minds through Christ Jesus.", "Philippians 4:7", "King James Bible", "faith"],
    ["Be not forgetful to entertain strangers: for thereby some have entertained angels unawares.", "Hebrews 13:2", "King James Bible", "faith"],
    ["And God said, Let there be light: and there was light.", "Genesis 1:3", "King James Bible", "faith"],
    ["However mean your life is, meet it and live it; do not shun it and call it hard names.", "Henry David Thoreau", "Walden", "wisdom"],
    ["I would rather sit on a pumpkin and have it all to myself, than be crowded on a velvet cushion.", "Henry David Thoreau", "Walden", "wisdom"],
    ["If you have built castles in the air, your work need not be lost; that is where they should be. Now put the foundations under them.", "Henry David Thoreau", "Walden", "inspiring"],
    ["Insist on yourself; never imitate.", "Ralph Waldo Emerson", "Self-Reliance", "inspiring"],
    ["There is a wisdom of the head, and a wisdom of the heart.", "Charles Dickens", "Hard Times", "literature"],
    ["The man with a new idea is a crank until the idea succeeds.", "Mark Twain", "Following the Equator", "wisdom"],
    ["A moment's insight is sometimes worth a life's experience.", "Oliver Wendell Holmes", "The Professor at the Breakfast-Table", "wisdom"],
    ["Take care of the sense, and the sounds will take care of themselves.", "Lewis Carroll", "Alice's Adventures in Wonderland", "children"],
    ["Business, you know, may bring money, but friendship hardly ever does.", "Jane Austen", "Emma", "literature"],
    ["The strongest principle of growth lies in human choice.", "George Eliot", "Daniel Deronda", "literature"],
    ["Do I contradict myself? Very well then I contradict myself, I am large, I contain multitudes.", "Walt Whitman", "Song of Myself", "poetry"],
    ["Love looks not with the eyes, but with the mind, and therefore is winged Cupid painted blind.", "William Shakespeare", "A Midsummer Night's Dream", "shakespeare"],
    ["The robbed that smiles steals something from the thief.", "William Shakespeare", "Othello", "shakespeare"],
    ["Please all, and you will please none.", "Aesop", "The Man, the Boy, and the Donkey", "wisdom"],
    ["Few things are impossible to diligence and skill.", "Samuel Johnson", "Rasselas", "wisdom"],
    ["Learning is not attained by chance, it must be sought for with ardor and attended to with diligence.", "Abigail Adams", "Letter to John Quincy Adams", "history"],
    ["Heap on more wood! the wind is chill; but let it whistle as it will, we'll keep our Christmas merry still.", "Walter Scott", "Marmion", "christmas"],
    ["At Christmas play and make good cheer, for Christmas comes but once a year.", "Thomas Tusser", "", "christmas"],
    ["Joy to the world! the Lord is come; let earth receive her King.", "Isaac Watts", "Joy to the World", "christmas"],
    ["Hark! the herald angels sing, Glory to the newborn King.", "Charles Wesley", "Hark! The Herald Angels Sing", "christmas"],
    ["It came upon the midnight clear, that glorious song of old.", "Edmund Sears", "It Came Upon the Midnight Clear", "christmas"]
  ];
  CX.library = { QUOTES: QUOTES };
})(typeof window !== 'undefined' ? window : globalThis);
