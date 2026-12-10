'use strict';
// Kids Detective Club: nobody is hurt. Something has gone missing, a prankster took it and hid it.
// The four answers become: who took it (culprit), whose it was (owner), what went missing, where it was hidden.
// "weapons" here are the missing items and "locations" are the hiding spots; the build sets the
// printed labels (Culprit, Owner, Missing item, Hiding spot) for these settings.
module.exports = [
  {
    id: 'pet-show',
    theme: 'Pet Show Mystery',
    style: 'kids',
    blurb: 'The prize rosette has vanished before the best-in-show parade.',
    roles: ['Dog Walker', 'Vet', 'Show Judge', 'Rabbit Owner', 'Bird Trainer', 'Pet Groomer', 'Hamster Fan', 'Pond Keeper', 'Snack Seller', 'Announcer', 'Dog Trainer', 'Cat Lady', 'Photographer', 'Farmer', 'Lizard Expert', 'Helper'],
    weapons: ['Gold Rosette', 'Trophy Cup', 'Dog Bowl', 'Squeaky Toy', 'Pet Brush', 'Bird Whistle', 'Leash', 'Bone Biscuit', 'Fancy Collar', 'Medal', 'Cushion'],
    locations: ['Kennel', 'Hutch', 'Fish Tank', 'Grooming Table', 'Judging Ring', 'Hay Pile', 'Snack Stall', 'Water Trough', 'Bird Cage', 'Cat Basket', 'Picnic Rug', 'Toy Box'],
    scenes: ['The Grand Parade', 'Grooming Time', 'The Judging Ring', 'Snack Break', 'The Agility Course', 'Best in Show'],
    evidence: ['Paw Print', 'Feather', 'Carrot', 'Whisker', 'Name Tag', 'Ribbon', 'Treat Bag', 'Hamster Wheel', 'Tennis Ball', 'Number Card', 'Kitten', 'Puppy', 'Bunny', 'Tortoise', 'Parrot', 'Goldfish', 'Sticker', 'Balloon', 'Lollipop', 'Sun Hat', 'Muddy Boot', 'Sandwich'],
    story: 'It was the sunniest Saturday of the year, and every pet in town had come to the park for the Pet Show. Dogs wagged, bunnies twitched and a parrot told jokes to anyone who would listen. Just before the Best in Show parade, the judge opened the prize box and gasped. The prizes were gone! Somebody at the show had played a sneaky trick. Can you follow the clues and find out who, what and where?'
  },
  {
    id: 'science-fair',
    theme: 'Science Fair Mystery',
    style: 'kids',
    blurb: 'The volcano project is missing its fizz, and the blue ribbon is gone too.',
    roles: ['Science Teacher', 'Principal', 'Robot Builder', 'Volcano Maker', 'Rocket Fan', 'Bug Collector', 'Plant Grower', 'Inventor', 'Class Pet Keeper', 'Lunch Lady', 'Janitor', 'Judge', 'Twin Brother', 'New Student', 'Chess Champion', 'Librarian'],
    weapons: ['Blue Ribbon', 'Baking Soda', 'Toy Robot', 'Telescope', 'Ant Farm', 'Magnifying Glass', 'Solar Panel', 'Model Rocket', 'Lab Goggles', 'Globe', 'Sundial', 'Prism'],
    locations: ['Gym Floor', 'Lab Bench', 'Supply Cupboard', 'Lunch Hall', 'Stage', 'Coat Pegs', 'Bike Rack', 'Locker', 'Art Room', 'Music Room', 'Playground', 'Book Corner'],
    scenes: ['Setting Up the Tables', 'The Volcano Test', 'Robot Races', 'Lunch Break', 'Judging Time', 'The Prize Ceremony'],
    evidence: ['Test Tube', 'Battery', 'Wire', 'Poster Board', 'Glue Stick', 'Crayon', 'Notebook', 'Pencil Case', 'Ruler', 'Magnet', 'Seedling', 'Ladybug', 'Fossil', 'Crystal', 'Lab Coat', 'Stopwatch', 'Lemon', 'Vinegar', 'Paper Plane', 'Bubble', 'Lunchbox', 'Calculator'],
    story: 'The gym was full of bubbling volcanoes, buzzing robots and a very confused ant farm. Everyone wanted the blue ribbon for the best project. But when the judges came back from lunch, something important had disappeared, and one project had been mysteriously moved. Somebody in the room knows exactly what happened. Find every clue word, cross off the suspects, and crack the case before the prize ceremony!'
  },
  {
    id: 'birthday-party',
    theme: 'Birthday Party Mystery',
    style: 'kids',
    blurb: 'The birthday cake was right here a minute ago. Who took it?',
    roles: ['Birthday Girl', 'Big Sister', 'Little Brother', 'Best Friend', 'Clown', 'Magician', 'Grandma', 'Uncle', 'Neighbor', 'Puppy', 'Face Artist', 'Entertainer', 'Cousin', 'New Kid', 'Babysitter', 'Party Planner'],
    weapons: ['Birthday Cake', 'Party Hat', 'Gift Box', 'Magic Wand', 'Party Balloon', 'Candy Bag', 'Party Drum', 'Cupcake', 'Teddy Bear'],
    locations: ['Bouncy Castle', 'Treehouse', 'Garden Shed', 'Under the Table', 'Toy Chest', 'Sandpit', 'Paddling Pool', 'Kitchen', 'Swing Set', 'Doghouse', 'Laundry Basket', 'Wardrobe'],
    scenes: ['The Guests Arrive', 'Pass the Parcel', 'The Magic Show', 'Musical Chairs', 'Cake Time', 'Party Bags'],
    evidence: ['Candle', 'Streamer', 'Confetti', 'Present', 'Wrapping Paper', 'Bow', 'Invitation', 'Sweet', 'Lemonade', 'Sticker', 'Crown', 'Party Bag', 'Jelly', 'Ice Cream', 'Sprinkles', 'Whistle', 'Face Paint', 'Bubble Wand', 'Card', 'Rabbit', 'Top Hat', 'Sock'],
    story: 'Everything was ready for the best birthday party ever: a bouncy castle, a magician and the biggest chocolate cake in the world. The guests played games, the magician pulled a rabbit from his hat, and then everyone ran inside for cake. But the table was empty! Some crumbs, a muddy footprint and a trail of sprinkles are the only clues. Who took the treat, and where did they hide it?'
  },
  {
    id: 'ice-cream-parlor',
    theme: 'Ice Cream Parlor Mystery',
    style: 'kids',
    blurb: 'The secret recipe for Rainbow Swirl has melted away.',
    roles: ['Ice Cream Maker', 'Shop Owner', 'Waffle Baker', 'Delivery Kid', 'Lifeguard', 'Ice Cream Critic', 'Twins', 'Lollipop Seller', 'Beach Ranger', 'Grandpa', 'Mail Carrier', 'Skateboarder', 'Bus Driver', 'Lemonade Seller', 'Kite Flyer', 'Shop Cat'],
    weapons: ['Secret Recipe', 'Golden Scoop', 'Sprinkle Jar', 'Cone Stack', 'Topping Bowl', 'Sundae Glass', 'Sauce Bottle', 'Waffle Tin', 'Ice Cream Cake', 'Tip Jar', 'Scooper', 'Shop Bell', 'Sauce Jug'],
    locations: ['Freezer', 'Counter', 'Back Door', 'Parasol Table', 'Waffle Iron', 'Ice Machine', 'Store Room', 'Beach Hut', 'Bench', 'Flower Pot', 'Cash Till', 'Bin Shed'],
    scenes: ['Opening Time', 'The Hot Afternoon Rush', 'Behind the Counter', 'The Freezer Room', 'Sundae Contest', 'Closing Time'],
    evidence: ['Vanilla', 'Chocolate', 'Strawberry', 'Mint Chip', 'Bubblegum', 'Banana', 'Sprinkles', 'Cherry', 'Wafer', 'Napkin', 'Spoon', 'Paper Cup', 'Flake', 'Fudge', 'Marshmallow', 'Sunscreen', 'Sandal', 'Beach Ball', 'Bucket', 'Spade', 'Seagull', 'Sun Hat'],
    story: 'Scoops is the most famous ice cream parlor by the sea, all because of one secret recipe: Rainbow Swirl. On the hottest day of the summer, with a queue all the way to the pier, the recipe card vanished from its hiding place. Without it there will be no Rainbow Swirl tomorrow! Someone in the shop is hiding a sticky secret. Follow the drips and find out who did it.'
  },
  {
    id: 'easter-egg-hunt',
    theme: 'Easter Egg Hunt Mystery',
    style: 'kids',
    blurb: 'The golden egg has disappeared before the big egg hunt.',
    roles: ['Easter Helper', 'Garden Keeper', 'Chocolate Maker', 'Duckling', 'Bunny Costume', 'Mayor', 'Choir Singer', 'Farmer', 'Baker', 'Teacher', 'Big Brother', 'Gran', 'Duck Keeper', 'Shepherd', 'Basket Weaver', 'Florist'],
    weapons: ['Golden Egg', 'Easter Basket', 'Chocolate Bunny', 'Bonnet', 'Egg Paint', 'Jelly Beans', 'Prize Medal', 'Daffodil Bunch', 'Garden Map', 'Rattle', 'Trowel'],
    locations: ['Flower Bed', 'Hollow Log', 'Duck Pond', 'Greenhouse', 'Hedge Maze', 'Wheelbarrow', 'Bird Bath', 'Tree Stump', 'Rabbit Hole', 'Watering Can', 'Picnic Blanket', 'Garden Gate'],
    scenes: ['The Starting Whistle', 'Searching the Hedge Maze', 'By the Duck Pond', 'The Bonnet Parade', 'The Prize Table', 'Home Time'],
    evidence: ['Painted Egg', 'Chick', 'Lamb', 'Tulip', 'Ribbon', 'Grass', 'Carrot', 'Feather', 'Butterfly', 'Snail', 'Raincoat', 'Welly Boot', 'Hot Cross Bun', 'Basket Bow', 'Marshmallow', 'Foil Wrapper', 'Clue Note', 'Paintbrush', 'Pebble', 'Puddle', 'Bluebell', 'Sticker'],
    story: 'Spring had arrived at Buttercup Gardens, and two hundred chocolate eggs were hidden among the flowers for the big Easter egg hunt. The best prize of all was a single golden egg. But when the gardener went to check it was still in its secret spot, it was gone! Little footprints lead in three directions. Can you hunt down the clues, find the culprit and discover where the golden egg is hiding?'
  },
  {
    id: 'treehouse-club',
    theme: 'Treehouse Club Mystery',
    style: 'kids',
    blurb: 'The club’s secret codebook is missing, and only members know the password.',
    roles: ['Club Leader', 'Code Keeper', 'Lookout', 'Map Maker', 'Snack Boss', 'Treasurer', 'New Member', 'Neighbor Kid', 'Little Sister', 'Uncle Joe', 'Paper Boy', 'Squirrel', 'Rival Club', 'Bike Champion', 'Glider Fan', 'Old Gardener'],
    weapons: ['Codebook', 'Spyglass', 'Rope Ladder', 'Walkie Talkie', 'Club Badge', 'Treasure Map', 'Flashlight', 'Secret Key', 'Money Tin', 'Kazoo'],
    locations: ['Treehouse', 'Rope Swing', 'Garden Shed', 'Tire Swing', 'Bike Path', 'Vegetable Patch', 'Fort', 'Mailbox', 'Hammock', 'Bird House', 'Woodpile', 'Fence Gap'],
    scenes: ['The Club Meeting', 'The Secret Password', 'The Lookout Post', 'The Rival Club', 'Snack Time', 'Case Closed'],
    evidence: ['Acorn', 'Pinecone', 'Comic Book', 'Marble', 'Yo Yo', 'Paper Plane', 'Chalk', 'Whistle', 'Compass', 'Notebook', 'Pencil', 'Cookie', 'Juice Box', 'Sticker', 'Kite', 'Leaf', 'Twig', 'Caterpillar', 'Robin Egg', 'Shoelace', 'Bandage', 'Sunflower'],
    story: 'The Oak Street Detectives meet every Friday in the treehouse at the bottom of the garden. Members must know the secret password, and the club’s codebook holds every secret they have ever solved. This Friday the codebook was gone, and the ladder had been pulled up from the inside! The detectives have a case of their own to crack. Read the clues, cross out the suspects and save the club.'
  }
];
