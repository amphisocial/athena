/*
 * curriculum-ap.js — AP courses for grades 10, 11 and 12.
 *
 * Each course is a strand of the 'ap' subject and its units are the topics.
 * Unit names are written in our own words from what each course covers.
 * AP is a trademark of the College Board, which isn't connected with Boardsy
 * and doesn't endorse it; the course names only say what a topic prepares for.
 *
 * The same courses appear in all three grades, because students take AP
 * classes in different years. Ids include the grade, so each is its own row.
 */
const COURSES = [
  // ---- math ---------------------------------------------------------------
  { course: 'AP Precalculus', units: [
    'Polynomial and rational functions',
    'Exponential and logarithmic functions',
    'Trigonometric and polar functions',
    'Parametric equations, vectors and matrices'
  ] },
  { course: 'AP Calculus AB', units: [
    'Limits and continuity',
    'Derivatives and the rules for finding them',
    'Chain rule and implicit differentiation',
    'Using derivatives: rates, motion and optimization',
    'Integrals and the fundamental theorem',
    'Differential equations and slope fields',
    'Area and volume with integrals'
  ] },
  { course: 'AP Calculus BC', units: [
    'Integration by parts and partial fractions',
    'Logistic growth and Euler’s method',
    'Parametric, polar and vector calculus',
    'Infinite series and convergence tests',
    'Taylor and Maclaurin series'
  ] },
  { course: 'AP Statistics', units: [
    'Describing one-variable data',
    'Two-variable data and regression',
    'Designing samples and experiments',
    'Probability and random variables',
    'Sampling distributions',
    'Confidence intervals',
    'Significance tests and chi-square'
  ] },
  // ---- science ------------------------------------------------------------
  { course: 'AP Physics 1', units: [
    'Kinematics in one and two dimensions',
    'Forces and Newton’s laws',
    'Work, energy and power',
    'Linear momentum',
    'Torque and rotational motion',
    'Oscillations and simple harmonic motion',
    'Fluids'
  ] },
  { course: 'AP Physics 2', units: [
    'Thermodynamics and ideal gases',
    'Electric force, field and potential',
    'Electric circuits with capacitors',
    'Magnetism and induction',
    'Geometric and wave optics',
    'Quantum, atomic and nuclear physics'
  ] },
  { course: 'AP Physics C: Mechanics', units: [
    'Kinematics with calculus',
    'Newton’s laws with variable forces',
    'Work, energy and power with calculus',
    'Systems of particles and momentum',
    'Rotation and angular momentum',
    'Oscillations and gravitation'
  ] },
  { course: 'AP Physics C: Electricity and Magnetism', units: [
    'Electrostatics and Gauss’s law',
    'Conductors, capacitors and dielectrics',
    'Electric circuits and RC circuits',
    'Magnetic fields and Ampère’s law',
    'Electromagnetic induction and Maxwell’s equations'
  ] },
  { course: 'AP Chemistry', units: [
    'Atomic structure and electron configuration',
    'Molecular structure and bonding',
    'Intermolecular forces and properties',
    'Chemical reactions and stoichiometry',
    'Kinetics',
    'Thermodynamics and enthalpy',
    'Equilibrium',
    'Acids, bases and buffers',
    'Entropy, free energy and electrochemistry'
  ] },
  { course: 'AP Biology', units: [
    'The chemistry of life',
    'Cell structure and function',
    'Cellular energetics',
    'Cell communication and the cell cycle',
    'Heredity',
    'Gene expression and regulation',
    'Natural selection and evolution',
    'Ecology'
  ] },
  { course: 'AP Environmental Science', units: [
    'Ecosystems and biodiversity',
    'Populations',
    'Earth systems and resources',
    'Land and water use',
    'Energy resources and consumption',
    'Pollution',
    'Global change'
  ] },
  // ---- computer science ---------------------------------------------------
  { course: 'AP Computer Science A', units: [
    'Primitive types and using objects',
    'Boolean logic and if statements',
    'Loops',
    'Writing classes',
    'Arrays and ArrayLists',
    '2D arrays',
    'Inheritance and recursion'
  ] },
  { course: 'AP Computer Science Principles', units: [
    'Creative development and collaboration',
    'Data and how computers store it',
    'Algorithms and programming',
    'Computer systems and networks',
    'The impact of computing'
  ] },
  // ---- English, history and social science --------------------------------
  { course: 'AP English Language and Composition', units: [
    'The rhetorical situation',
    'Claims, evidence and reasoning',
    'Writing an argument',
    'Analyzing an author’s choices',
    'Synthesizing sources'
  ] },
  { course: 'AP English Literature and Composition', units: [
    'Reading short fiction',
    'Reading poetry',
    'Reading longer fiction and drama',
    'Writing literary analysis'
  ] },
  { course: 'AP US History', units: [
    'Early America and colonization',
    'The road to revolution and a new nation',
    'Growth, reform and expansion',
    'The Civil War and Reconstruction',
    'Industry, immigration and the Gilded Age',
    'World wars and the Great Depression',
    'The Cold War and civil rights',
    'Modern America'
  ] },
  { course: 'AP World History: Modern', units: [
    'Societies around the world in 1200 to 1450',
    'Networks of exchange',
    'Land-based empires',
    'Ocean exploration and new connections',
    'Revolutions',
    'Industrialization and imperialism',
    'Global conflict in the twentieth century',
    'Cold War, decolonization and globalization'
  ] },
  { course: 'AP US Government and Politics', units: [
    'Foundations of American democracy',
    'Congress, the president and the courts',
    'Civil liberties and civil rights',
    'Political ideas and beliefs',
    'Elections, parties and media'
  ] },
  { course: 'AP Macroeconomics', units: [
    'Scarcity, choice and markets',
    'Measuring the economy: GDP, inflation and jobs',
    'Aggregate demand and supply',
    'Money, banks and monetary policy',
    'Fiscal policy and long-run growth',
    'Trade and exchange rates'
  ] },
  { course: 'AP Microeconomics', units: [
    'Supply and demand',
    'Elasticity and consumer choice',
    'Costs and production',
    'Market structures: competition to monopoly',
    'Labor and factor markets',
    'Market failure and the role of government'
  ] },
  { course: 'AP Psychology', units: [
    'Research methods in psychology',
    'The brain, senses and perception',
    'Learning and memory',
    'Thinking, intelligence and motivation',
    'Development across the lifespan',
    'Personality and social psychology',
    'Mental health and treatment'
  ] },
  { course: 'AP Human Geography', units: [
    'Maps and geographic thinking',
    'Population and migration',
    'Culture and language',
    'Political geography',
    'Agriculture and land use',
    'Cities and urban change',
    'Industry and economic development'
  ] }
];

const AP_GRADES = [10, 11, 12];

const AP_CURRICULUM = [];
for (const grade of AP_GRADES) {
  for (const c of COURSES) {
    AP_CURRICULUM.push({
      grade,
      subject: 'ap',
      strand: c.course,
      topics: c.units.map((title) => ({ title, standard: '' }))
    });
  }
}

module.exports = { AP_CURRICULUM, AP_COURSES: COURSES.map((c) => c.course), AP_GRADES };
