/*
 * Name styles for the Case Setting Vault. Each setting picks one, so the people fit the place and
 * the era: a Regency ballroom gets Regency names, a tech startup gets today's names.
 *
 * female, male: given names. Victims are single given names; suspects are a given name plus
 *        a family name from last (or lastF / lastM where the second name depends on gender)
 * last:  family names, or the second part of a name where the era had none (Roman family names)
 *
 * Plain A–Z letters only: the grid has no accents (Zoë is ZOE, Søren is SOREN). The build drops
 * palindromes (ANNA, OTTO) and any name that would hide inside another entry, so the lists may be
 * generous. No combination is meant to be a real person; BLOCK lists famous pairs to skip.
 */
'use strict';

function w(s) { return s.split(/\s+/).filter(Boolean); }

const STYLES = {
  classic: {
    label: 'Classic English village',
    female: w(`
      Agatha Alice Amelia Audrey Beatrice Bernice Blanche Bridget Caroline Cecily Charlotte Clara Constance
      Cordelia Daphne Deborah Dorothy Edith Eleanor Elinor Eloise Esther Evelyn Felicity Fiona Florence Frances
      Georgina Gillian Gwendolyn Harriet Hazel Heather Henrietta Imogen Isobel Jemima Joanna Josephine Judith
      Juliet Katharine Laura Lavinia Letitia Lillian Lorna Louisa Lucinda Lydia Mabel Margaret Marian Marjorie
      Matilda Maud Meredith Millicent Miranda Muriel Nancy Nora Olivia Pamela Patricia Penelope Philippa Phoebe
      Phyllis Primrose Prudence Rosalind Rosemary Sabrina Sarah Sophia Stella Susannah Sybil Tabitha Theodora
      Ursula Veronica Victoria Violet Winifred Yvonne
    `),
    male: w(`
      Adrian Alastair Albert Alfred Ambrose Angus Archibald Arthur Barnaby Bartholomew Basil Benedict Bertram
      Cedric Charles Christopher Clement Colin Crispin Cuthbert Cyril Desmond Dominic Douglas Duncan Edgar Edmund
      Edward Edwin Felix Fergus Francis Frederick Geoffrey Gerald Gilbert Gordon Graham Gregory Harold Horace Hugh
      Humphrey Ian Jasper Jeremy Julian Kenneth Lawrence Leonard Lionel Malcolm Martin Maurice Montague Nigel
      Norman Oliver Oswald Percival Peregrine Quentin Ralph Reginald Rodney Roland Rupert Sebastian Simon Stanley
      Stuart Terence Thomas Timothy Tobias Trevor Victor Walter Wilfred William
    `),
    last: w(`
      Ashby Ashworth Atherton Barlow Beckett Bellamy Bramley Brook Calloway Carrow Clayborne Crane Cresswell
      Dalby Darrow Davenport Denholm Dunmore Eastwood Elmsley Fairfax Fenwick Fletcher Garland Gilmore Godwin
      Greaves Hadley Halloway Hartley Haskett Hayward Hemming Holloway Hopwood Kendall Lambert Langley Larkin
      Lyndon Marlow Merriweather Morland Nettleton Norbury Oakley Ormsby Pemberton Pennington Plumb Prescott
      Quarles Radcliffe Ramsden Redgrave Ridley Rowntree Sackville Saddler Selby Sherwood Spalding Stanhope
      Sutcliffe Swinburne Tanner Thornbury Tilbury Underhill Vickers Wadsworth Wainwright Warburton Weatherby
      Whitcombe Whitmore Winterbourne Woodhouse Yardley
    `)
  },

  victorian: {
    label: 'Victorian and Regency',
    female: w(`
      Adelaide Agnes Alberta Amelia Antonia Arabella Augusta Beatrix Caroline Cassandra Catherine Cecilia
      Charlotte Clarissa Cordelia Dorothea Drusilla Eleanora Eliza Elizabeth Euphemia Evangeline Florence
      Frederica Georgiana Harriet Henrietta Honoria Isabella Isadora Jemima Josephine Leonora Letitia Louisa
      Lucretia Lydia Marianne Matilda Millicent Minerva Ophelia Philippa Prudence Rosamund Seraphina Sophronia
      Theodosia Victoria Violetta Wilhelmina Winifred Araminta Clementine Hortensia Mirabel Octavia Perpetua
      Rowena Temperance Verity Constance Eugenia Felicia Gwendoline Lavinia Marigold Penelope Rosalind
    `),
    male: w(`
      Ambrose Algernon Archibald Augustus Bartholomew Benedict Bertram Cornelius Cuthbert Ebenezer Edmund
      Edgar Erasmus Ezekiel Fitzwilliam Frederick Gideon Gilbert Horatio Ignatius Jasper Jeremiah Josiah
      Lancelot Leopold Lucius Montague Mortimer Nathaniel Octavius Percival Peregrine Phineas Quentin Rupert
      Septimus Silas Theodore Thaddeus Tobias Valentine Wilberforce Barnabas Clarence Cyrus Darcy Ellery
      Everard Fabian Granville Hector Hugo Lucian Mordecai Oswin Reginald Rufus Sebastian Tristram Virgil
    `),
    last: w(`
      Ashcombe Ashford Aubrey Avery Beauchamp Blythe Brightwell Carlisle Cavendish Chatterton Clifford
      Courtenay Darnley Delacourt Devereux Drummond Ellingham Fitzroy Fortescue Gresham Grimshaw Hargreaves
      Harcourt Ingram Kensington Lacey Lennox Lockhart Marchbanks Mortlake Northcote Pembroke Penrose Quill
      Ravenscroft Rothwell Sinclair Stratton Talbot Tennant Thorne Tremaine Tressilian Vane Verney Waverley
      Westbrook Whitlock Winthrop Wolcott Wycliffe Blackthorn Greystoke Ashdown Hollingsworth Fairweather
      Montrose Ravensworth
    `)
  },

  vintageAmerican: {
    label: 'Old-time American',
    female: w(`
      Abigail Adeline Alma Annabelle Augusta Bessie Beulah Clara Cora Daisy Delia Della Dorothy Edna Effie
      Eliza Elsie Emmaline Estelle Ethel Etta Eudora Evangeline Fannie Flora Florence Georgia Geneva Gertrude
      Goldie Hattie Hazel Henrietta Ida Imogene Inez Irene Josephine Laverne Lela Lettie Lillie Lorena Lottie
      Louella Lucille Mabel Mae Mamie Maxine Melba Minnie Myrtle Nell Nettie Olive Opal Ora Pearl Pauline Rosetta
      Ruby Sadie Savannah Theda Velma Verna Viola Wilma Winnie Zelda
    `),
    male: w(`
      Abner Alonzo Amos Augustus Barney Beauregard Buford Calvin Chester Clarence Clayton Clement Clifton Cyrus
      Dewey Earl Eldon Elijah Elmer Emmett Ezra Floyd Gideon Grady Harlan Harvey Hiram Homer Horace Hoyt Irving
      Jebediah Jesse Lafayette Leland Lemuel Luther Mack Marshall Merle Milton Morris Newton Obadiah Orville
      Otis Percy Porter Rufus Russell Sherman Silas Thaddeus Truman Ulysses Virgil Wallace Wendell Wilbur
      Willis Woodrow Zachariah Zeke Beckett Boone Clyde Delmar Ellis Forrest Garland Hollis Lyle Royce
    `),
    last: w(`
      Abernathy Barlow Beaumont Boudreaux Calhoun Carver Chamberlain Claiborne Colfax Crockett Culpepper
      Dabney Delacroix Dunbar Ellsworth Fairchild Fontaine Garrison Granger Hollister Huckabee Jefferies
      Kincaid Landry LaRue Lowell Maddox Magruder Mayfield McAllister Merriwether Montgomery Pettigrew
      Pickering Prewitt Quincy Rutledge Sawyer Shelby Slocum Sterling Tolliver Tremont Tucker Vandermeer
      Wakefield Whitaker Whittington Wilcox Winslow Yancey Beauchamp Caldwell Dupree Gentry Holcomb Kingsbury
      Lockhart Marchand Pembroke Radford Sutton Thibodeaux Underwood Waverly Ashcroft Bristow Copeland
      Hargrove
    `)
  },

  modern: {
    label: 'Today',
    female: w(`
      Aaliyah Abby Addison Adriana Aisha Alexa Alicia Amara Amber Andrea Angela Aria Ashley Aubrey Bailey Bianca
      Brianna Brooke Camila Carmen Chelsea Chloe Ciara Daniela Danielle Delaney Destiny Eden Elena Elise Emily
      Erica Faith Fatima Gabriella Gemma Georgia Haley Harper Imani Isabel Jade Jasmine Jenna Jessica Jordan
      Kaitlyn Kayla Keira Kendra Kiara Kylie Layla Leah Lauren Lena Lila Lindsey Mackenzie Madison Maya Megan
      Melissa Mia Miranda Monica Morgan Naomi Natalia Nicole Nina Paige Paris Priya Quinn Rachel Riley Rosa
      Sabrina Samara Savannah Selena Serena Sienna Skylar Sofia Tara Tessa Valerie Vanessa Whitney Yasmin Zara
    `),
    male: w(`
      Aaron Adrian Aiden Alex Andre Austin Blake Brandon Brett Bryce Caleb Cameron Carlos Carter Chase Cody Connor
      Corey Damian Dante Darius Derek Devin Diego Dylan Elias Emmett Ethan Evan Felix Finn Gavin Grant Hector Hunter
      Isaac Jace Jalen Jared Jason Javier Jesse Joel Jonah Jordan Julian Justin Kai Kieran Kyle Landon Leon Levi
      Logan Lucas Luis Malik Marco Mason Mateo Miles Nathan Nico Noah Omar Owen Parker Pedro Rafael Reid Rohan
      Ryan Sanjay Sean Shane Spencer Tanner Theo Travis Trent Tyler Victor Wesley Xavier Zane
    `),
    last: w(`
      Abbott Alvarez Archer Bennett Brennan Briggs Calder Carver Castillo Chen Collins Conway Dalton Delgado
      Donovan Ellison Emerson Fischer Fletcher Foster Garrett Graves Hale Harmon Hayes Holt Ibarra Jansen Kemp
      Khan Kowalski Lambert Lawson Lennon Maddox Malone Marsh Mercer Morales Nash Navarro Novak Okafor Ortega
      Patel Pierce Quinlan Ramirez Reyes Riggs Rios Ruiz Santos Sawyer Shah Sloane Soto Stone Sutton Tanaka
      Torres Vance Vaughn Walsh Webb Wilder Yates Zimmer Barlow Beckett Cortez Dunn Fraser Grayson Hendrix
      Jennings Keller Lowry Mendez Nolan Pratt Rhodes Salazar Thorne Wyatt Kendrick Larkin Moreno Prescott
    `)
  },

  italian: {
    label: 'Venetian and Italian',
    female: w(`
      Adelina Agnese Alessandra Allegra Annalisa Beatrice Benedetta Bianca Camilla Carlotta Caterina Cecilia
      Chiara Clarissa Concetta Cosima Donatella Elisabetta Eleonora Fabiola Federica Fiammetta Fiorella
      Francesca Gabriella Giada Ginevra Giovanna Giulia Graziella Isabella Lavinia Livia Lorenza Lucia Ludovica
      Marcella Margherita Marina Ottavia Paola Raffaella Rosalba Serafina Simonetta Valentina Vittoria
    `),
    male: w(`
      Alessandro Alvise Amadeo Andrea Angelo Antonio Benedetto Bernardo Cesare Claudio Cosimo Domenico Enrico
      Fabrizio Federico Filippo Flavio Francesco Gaspare Giacomo Giorgio Giovanni Girolamo Giuliano Lorenzo
      Luca Ludovico Marcello Marco Massimo Matteo Niccolo Orazio Ottavio Paolo Raffaele Riccardo Rinaldo
      Salvatore Sandro Silvio Stefano Teodoro Tommaso Ugo Valerio Vittorio Zaccaria
    `),
    last: w(`
      Albrizzi Barbarigo Bembo Bragadin Calbo Cappello Contarini Corner Dandolo Dolfin Donati Emo Falier
      Foscari Giustinian Gradenigo Grimani Lando Loredan Malipiero Marcello Mocenigo Morosini Pesaro Pisani
      Priuli Querini Sagredo Soranzo Tiepolo Trevisan Valier Vendramin Venier Zeno Zorzi Balbi Bonfadini
      Cornaro Ferraro Fontana Gritti Manin Michiel Rossetti Sanudo Tron Vianello Zane Barozzi Lombardo
    `)
  },

  norse: {
    label: 'Viking Age Norse',
    maxUses: 6,          // few bynames and patronymics, so each is shared more
    female: w(`
      Aldis Alfhild Asa Asdis Astrid Bergljot Bodil Brynhild Dagny Eira Freydis Frida Grima Gudrun Gunhild
      Gyda Halla Hallgerd Helga Hervor Hild Hildegunn Ingrid Ingunn Jorunn Ragna Ragnhild Rannveig Sigrid
      Signy Solveig Svanhild Thora Thorunn Thurid Tove Turid Unn Valdis Vigdis Yrsa Groa Herdis Ingibjorg
    `),
    male: w(`
      Arne Asbjorn Bjarni Bjorn Brand Dag Egil Einar Eirik Erling Finnbogi Gisli Grettir Gudmund Gunnar
      Hakon Halfdan Hallbjorn Harald Hauk Hjalmar Hrafn Ingolf Ivar Kalf Ketil Kjartan Knut Leif Ljot Magnus
      Njal Odd Olaf Orm Ragnar Ranulf Rolf Sigmund Sigurd Skarp Snorri Solvi Steinar Sten Svein Thorbjorn
      Thorgeir Thorkel Thorstein Torvald Ulf Vali Vemund Vigfus
    `),
    // second halves: patronymics (-son for men, -dottir for women) and bynames for anyone
    lastM: w(`Arnason Asgeirsson Bjornsson Egilsson Einarsson Eiriksson Gunnarsson Haraldsson Helgason Ingolfsson Ketilsson Leifsson Olafsson Ormsson Ragnarsson Sigurdsson Steinsson Sveinsson Thorsson Ulfsson`),
    lastF: w(`Arnadottir Bjornsdottir Einarsdottir Gunnarsdottir Hallsdottir Helgadottir Ketilsdottir Olafsdottir Sigurdsdottir Thorsdottir Ulfsdottir`),
    last: w(`Ironside Longbeard Fairhair Stormborn Ravenhair Woodcutter Seafarer Silvertongue Goldhand Hammerfall Frostbeard Greycloak Swiftfoot Wolfcoat Bearclaw`)
  },

  roman: {
    label: 'Ancient Roman',
    pairFemale: false,   // a Roman woman's name was her family name (Aurelia): never paired
    maxUses: 9,          // only a few dozen first names existed, so many men shared one
    female: w(`
      Aelia Aemilia Agrippina Antonia Aquilina Aurelia Caecilia Calpurnia Camilla Cassia Claudia Cornelia
      Domitia Fabia Faustina Flavia Fulvia Helvia Horatia Julia Junia Livia Lucilla Lucretia Marcella Minucia
      Octavia Petronia Plautia Pompeia Porcia Septimia Sergia Servilia Sulpicia Terentia Tullia Valeria Vipsania
    `),
    male: w(`
      Appius Aulus Caius Decimus Faustus Gnaeus Lucius Mamercus Manius Marcus Numerius Postumus Publius
      Quintus Servius Sextus Spurius Tertius Tiberius Titus Vibius
    `),
    // cognomina: a man known by his third name (Severus). Victims only, never paired.
    singles: w(`
      Albinus Atticus Balbus Celsus Crispus Felix Flaccus Gallus Lentulus Longinus Maximus Nerva Paullus
      Priscus Rufus Rusticus Sabinus Severus Silanus Varro Verus Aquila Bassus Corvinus Fronto Lupus Macer
      Naso Pollio Quietus Saturninus Secundus Tertullus Urbicus Valens
    `),
    last: w(`
      Aemilius Annius Antonius Aquillius Atilius Aurelius Caecilius Calpurnius Cassius Claudius Cornelius
      Curtius Domitius Fabius Flavius Fulvius Furius Helvius Horatius Junius Licinius Livius Lucretius
      Marcius Minucius Octavius Papirius Plautius Pompeius Porcius Quinctius Sempronius Sergius Servilius
      Sulpicius Terentius Tullius Valerius Vettius Vipsanius Volumnius
    `)
  },

  expedition: {
    label: '1920s expedition',
    // British excavators, Egyptian scholars and crew, French scholars: each keeps its own family names
    groups: [
      {
        female: w(`Adela Beatrice Cecily Clementine Constance Daphne Dorothea Edwina Elspeth Evangeline Florence
          Gertrude Gwendolyn Harriet Hermione Isadora Lavinia Leonora Lucinda Millicent Ophelia Philippa Prudence
          Rosalind Sybil Theodora Veronica Winifred`),
        male: w(`Ambrose Archibald Augustus Bertram Cecil Clarence Cornelius Cuthbert Desmond Edmund Ellery Everett
          Gilbert Horace Howard Hubert Lionel Mortimer Montague Neville Oswald Percival Reginald Roderick Rupert
          Septimus Theodore Wilfred`),
        last: w(`Ashdown Blackwell Carnaby Carstairs Chalmers Cholmondeley Davenport Dunraven Fairbrother Faversham
          Fortescue Gilchrist Greville Hampton Hawksworth Lennox Mainwaring Merriman Pendleton Peverell Prendergast
          Rathbone Sandford Somerset Strickland Thistlewood Trelawney Vanstone Wexford Whitlock`)
      },
      {
        female: w(`Amira Farida Laila Nadia Nour Rania Salma Yasmin Zahra Hoda Mona Samira Fatma Aziza`),
        male: w(`Ahmed Hassan Karim Khalil Mahmoud Mostafa Omar Rashid Samir Tarek Youssef Ibrahim Sayed Hamdi
          Fathi Gamal Kamal Adel Nabil Ezzat`),
        last: w(`Abdelaziz Farouk Haddad Mansour Nassar Rashad Saleh Sharif Hamdan Fahmy Ghali Sabry Wahba Selim
          Naguib Zaki`)
      },
      {
        female: w(`Georgette Marguerite Odette Solange Colette Simone Juliette Madeleine`),
        male: w(`Gaston Henri Lucien Marcel Pierre Etienne Armand Benoit Alphonse Emile Gustave Leon`),
        last: w(`Darrieux Fournier Lavalle Moreau Rousseau Mariette Lefebvre Duval Girard Bonnard Chevalier Lemaire`)
      }
    ]
  },

  kids: {
    label: 'Kids',
    female: w(`
      Abby Addie Alfie Amber Archie Ava Bella Benji Billy Bonnie Bobby Callie Charlie Chester Coco Daisy Danny
      Dottie Eddie Ellie Emma Ethan Evie Felix Frankie Freddie Georgie Ginger Goldie Gracie Hattie Henry Holly
      Izzy Jack Jamie Jasper Jojo Josie Katie Kiki Kitty Leo Libby Lily Lola Louie Lucy Luna Maddie Maggie Max
      Mia Millie Milo Molly Nellie Nico Noah Ollie Oscar Penny Pippa Polly Poppy Rosie Ruby Rudy Sadie Sam
      Sammy Sophie Stevie Sunny Teddy Tess Tilly Toby Tommy Willa Willow Winnie Zack Zoe Ziggy
      Arlo Bea Cleo Dash Eli Finn Gus Hugo Ivy Jude Kit Lulu Mabel Nora Otis Pip Quinn Remy Rex Rory Sage
      Theo Tilda Wren Xander Yara Zara Benny Clara Daphne Elsie Fern Gemma Harvey Iris Juno Kai Lenny Mila
      Ned Olive Percy Rosa Sully Tia Vera Wally Bertie Dora Elmo Fifi Gilly Huxley Indie Jonah Lottie Marlo
      Nina Orla Pete Reggie Sasha Tobias Vinnie Walt Zuri
    `),
    male: [],
    last: w(`
      Appleby Baxter Berry Biscuit Bloom Bramble Brightly Buttons Candle Clover Cobble Cricket Dapple Dewdrop
      Doodle Featherby Fiddle Gumdrop Hazelnut Honeywell Jellybean Jolly Juniper Kettle Lollipop Maple Marble
      Merryweather Muffin Nutmeg Peabody Pebble Pepper Pickle Plum Puddle Quill Ribbon Robin Sparkle Sprout
      Sunbeam Thimble Tinker Toffee Tumble Twinkle Waffle Whistle Wiggle Willoughby Wren Yarrow Zigzag
    `)
  }
};

// Famous pairs never to print as a suspect (the build skips them even if the pieces come up).
const BLOCK = new Set([
  'MARCUSANTONIUS', 'MARCUSAURELIUS', 'GAIUSJULIUS', 'MARCUSTULLIUS', 'LUCIUSCORNELIUS', 'LUCIUSLICINIUS',
  'ERIKTHERED', 'LEIFERIKSSON', 'HARALDFAIRHAIR', 'IVARIRONSIDE', 'BJORNIRONSIDE', 'RAGNARLOTHBROK',
  'HOWARDCARTER', 'GIACOMOCASANOVA', 'MARCOPOLO', 'LORENZOMEDICI', 'ELIZABETHBENNET', 'FITZWILLIAMDARCY',
  // Roman consuls, emperors and writers
  'TIBERIUSCLAUDIUS', 'GNAEUSPOMPEIUS', 'LUCIUSSERGIUS', 'PUBLIUSCORNELIUS', 'MARCUSPORCIUS', 'TITUSFLAVIUS',
  'LUCIUSJUNIUS', 'MARCUSJUNIUS', 'DECIMUSJUNIUS', 'QUINTUSFABIUS', 'TITUSLIVIUS', 'MARCUSLICINIUS',
  'CAIUSJULIUS', 'MARCUSAEMILIUS', 'LUCIUSAEMILIUS', 'QUINTUSHORATIUS', 'PUBLIUSCLAUDIUS', 'APPIUSCLAUDIUS',
  'SERVIUSTULLIUS', 'SERVIUSSULPICIUS', 'LUCIUSDOMITIUS', 'GNAEUSDOMITIUS', 'TIBERIUSSEMPRONIUS',
  'CAIUSSEMPRONIUS', 'MARCUSCLAUDIUS', 'MARCUSFURIUS', 'TITUSQUINCTIUS', 'LUCIUSQUINCTIUS', 'MARCUSATILIUS',
  'PUBLIUSLICINIUS', 'MARCUSOCTAVIUS', 'CAIUSOCTAVIUS', 'MARCUSVALERIUS', 'LUCIUSVALERIUS', 'PUBLIUSVALERIUS',
  // Norse kings and saga heroes
  'HARALDSIGURDSSON', 'OLAFHARALDSSON', 'IVARRAGNARSSON', 'BJORNRAGNARSSON', 'SIGURDRAGNARSSON',
  'HALFDANRAGNARSSON', 'MAGNUSOLAFSSON', 'LEIFEIRIKSSON', 'HARALDFAIRHAIR', 'EINAROLAFSSON',
  // Doges of Venice
  'FRANCESCOFOSCARI', 'ANDREAGRITTI', 'LUDOVICOMANIN', 'ENRICODANDOLO', 'ALVISEMOCENIGO', 'GIOVANNIMOCENIGO',
  'TOMMASOMOCENIGO', 'NICCOLOTRON', 'MARCOBARBARIGO', 'FRANCESCOMOROSINI', 'GIOVANNICORNER', 'ANDREACONTARINI',
  'DOMENICOCONTARINI', 'LORENZOTIEPOLO', 'GIOVANNIDANDOLO', 'ANDREADANDOLO', 'MARCOCORNER', 'PAOLORUCCO',
  'NICCOLOMARCELLO', 'PIETROGRADENIGO', 'MARCOZENO', 'RANIEROZENO', 'ALVISEPISANI', 'MARCOFOSCARINI',
  // film and book people the era lists could spell
  'ROSALINDRUSSELL', 'MARGARETLOCKWOOD', 'ZELDAFITZGERALD', 'EDWARDROCHESTER', 'ARTHURHASTINGS',
  'EDMUNDBERTRAM', 'CHARLOTTELUCAS', 'HARRIETSMITH', 'EMMAWOODHOUSE', 'EDWARDFERRARS', 'MARIANNEDASHWOOD',
  'ELINORDASHWOOD', 'HORACEGREELEY', 'TOMSAWYER', 'BECKYTHATCHER', 'HUCKFINN'
]);

module.exports = { STYLES, BLOCK };
