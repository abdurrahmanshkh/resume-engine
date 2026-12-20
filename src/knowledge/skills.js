// Skill taxonomy: [canonical, category, aliases...]. Used for canonicalisation, categorisation,
// JD keyword extraction and grounding (anti-hallucination) checks.
export const CATEGORIES = ['Languages', 'Backend and Databases', 'Frontend', 'AI and Data', 'Cloud and DevOps', 'Tools', 'Core Concepts'];

const T = [
  // Languages
  ['Java', 'Languages'], ['Python', 'Languages'], ['JavaScript', 'Languages', 'js', 'ecmascript', 'es6'],
  ['TypeScript', 'Languages', 'ts'], ['C', 'Languages'], ['C++', 'Languages', 'cpp'], ['C#', 'Languages', 'csharp'],
  ['Go', 'Languages', 'golang'], ['Rust', 'Languages'], ['Kotlin', 'Languages'], ['Swift', 'Languages'],
  ['PHP', 'Languages'], ['Ruby', 'Languages'], ['Scala', 'Languages'], ['R', 'Languages'], ['MATLAB', 'Languages'],
  ['SQL', 'Languages'], ['PL/SQL', 'Languages', 'plsql'], ['T-SQL', 'Languages', 'tsql'], ['COBOL', 'Languages'],
  ['Bash', 'Languages', 'shell scripting', 'shell'], ['PowerShell', 'Languages'], ['Dart', 'Languages'], ['Perl', 'Languages'],
  ['HTML5', 'Frontend', 'html'], ['CSS3', 'Frontend', 'css'], ['Solidity', 'Languages'], ['Assembly', 'Languages'],
  // Frontend
  ['React.js', 'Frontend', 'react', 'reactjs'], ['Next.js', 'Frontend', 'nextjs', 'next'], ['Vue.js', 'Frontend', 'vue', 'vuejs'],
  ['Nuxt.js', 'Frontend', 'nuxt'], ['Angular', 'Frontend', 'angularjs'], ['Svelte', 'Frontend'], ['SvelteKit', 'Frontend'],
  ['Tailwind CSS', 'Frontend', 'tailwind'], ['Bootstrap', 'Frontend'], ['SASS', 'Frontend', 'scss'], ['Redux', 'Frontend'],
  ['jQuery', 'Frontend'], ['Material UI', 'Frontend', 'mui'], ['shadcn/ui', 'Frontend', 'shadcn'], ['Vite', 'Frontend'],
  ['Webpack', 'Frontend'], ['React Native', 'Frontend'], ['Flutter', 'Frontend'], ['Three.js', 'Frontend', 'threejs'],
  ['Progressive Web Apps', 'Frontend', 'pwa'], ['Responsive Design', 'Frontend'], ['Astro', 'Frontend'], ['Remix', 'Frontend'],
  // Backend
  ['Node.js', 'Backend and Databases', 'node', 'nodejs'], ['Express.js', 'Backend and Databases', 'express', 'expressjs'],
  ['NestJS', 'Backend and Databases', 'nest.js'], ['Spring Boot', 'Backend and Databases', 'springboot'],
  ['Spring', 'Backend and Databases', 'spring framework'], ['Hibernate', 'Backend and Databases'], ['JPA', 'Backend and Databases'],
  ['Django', 'Backend and Databases'], ['Flask', 'Backend and Databases'], ['FastAPI', 'Backend and Databases'],
  ['ASP.NET', 'Backend and Databases', 'asp.net core', 'dotnet', '.net'], ['Laravel', 'Backend and Databases'],
  ['Ruby on Rails', 'Backend and Databases', 'rails'], ['GraphQL', 'Backend and Databases'], ['gRPC', 'Backend and Databases'],
  ['REST APIs', 'Backend and Databases', 'rest', 'restful', 'rest api', 'restful apis', 'restful api'],
  ['Microservices', 'Backend and Databases', 'microservice'], ['WebSockets', 'Backend and Databases', 'websocket', 'socket.io'],
  ['Prisma', 'Backend and Databases'], ['Sequelize', 'Backend and Databases'], ['Mongoose', 'Backend and Databases'],
  ['JWT', 'Backend and Databases'], ['OAuth', 'Backend and Databases', 'oauth2'], ['Kafka', 'Backend and Databases', 'apache kafka'],
  ['RabbitMQ', 'Backend and Databases'], ['Redis', 'Backend and Databases'],
  // Databases
  ['MySQL', 'Backend and Databases'], ['PostgreSQL', 'Backend and Databases', 'postgres'], ['MongoDB', 'Backend and Databases', 'mongo'],
  ['SQLite', 'Backend and Databases'], ['Oracle Database', 'Backend and Databases', 'oracle db', 'oracle'], ['SQL Server', 'Backend and Databases', 'mssql'],
  ['MariaDB', 'Backend and Databases'], ['Firebase', 'Backend and Databases', 'firestore'], ['Supabase', 'Backend and Databases'],
  ['DynamoDB', 'Backend and Databases'], ['Cassandra', 'Backend and Databases'], ['Elasticsearch', 'Backend and Databases'],
  ['H2 Database', 'Backend and Databases', 'h2'], ['IndexedDB', 'Backend and Databases'], ['Neo4j', 'Backend and Databases'],
  // AI & Data
  ['Machine Learning', 'AI and Data', 'ml'], ['Deep Learning', 'AI and Data'], ['Deep Reinforcement Learning', 'AI and Data', 'drl'],
  ['Natural Language Processing', 'AI and Data', 'nlp'], ['Computer Vision', 'AI and Data'], ['Generative AI', 'AI and Data', 'genai', 'gen ai'],
  ['Large Language Models', 'AI and Data', 'llm', 'llms'], ['RAG', 'AI and Data', 'retrieval-augmented generation', 'retrieval augmented generation'],
  ['Prompt Engineering', 'AI and Data'], ['TensorFlow', 'AI and Data'], ['PyTorch', 'AI and Data'], ['Keras', 'AI and Data'],
  ['scikit-learn', 'AI and Data', 'sklearn'], ['Pandas', 'AI and Data'], ['NumPy', 'AI and Data'], ['OpenCV', 'AI and Data'],
  ['Hugging Face', 'AI and Data', 'huggingface', 'hugging face transformers', 'transformers'], ['LangChain', 'AI and Data'], ['LangGraph', 'AI and Data'],
  ['LlamaIndex', 'AI and Data'], ['FAISS', 'AI and Data'], ['Pinecone', 'AI and Data'], ['ChromaDB', 'AI and Data', 'chroma'],
  ['Gemini API', 'AI and Data', 'gemini', 'google gemini'], ['OpenAI API', 'AI and Data', 'openai', 'gpt-4', 'gpt-4o', 'chatgpt api'],
  ['Dialogflow', 'AI and Data'], ['AlphaFold', 'AI and Data'], ['ESMFold', 'AI and Data'], ['GIS', 'AI and Data'],
  ['Tesseract OCR', 'AI and Data', 'tesseract', 'tesseract.js', 'ocr'], ['Power BI', 'AI and Data', 'powerbi'], ['Tableau', 'AI and Data'],
  ['Apache Spark', 'AI and Data', 'spark', 'pyspark'], ['Hadoop', 'AI and Data'], ['Airflow', 'AI and Data', 'apache airflow'],
  ['ETL', 'AI and Data'], ['Data Analysis', 'AI and Data', 'data analytics'], ['Data Visualization', 'AI and Data'],
  ['Statistics', 'AI and Data'], ['Matplotlib', 'AI and Data'], ['Jupyter', 'AI and Data', 'jupyter notebook'],
  // Cloud & DevOps
  ['AWS', 'Cloud and DevOps', 'amazon web services'], ['Azure', 'Cloud and DevOps', 'microsoft azure'], ['Google Cloud', 'Cloud and DevOps', 'gcp', 'google cloud platform'],
  ['Vertex AI', 'Cloud and DevOps'], ['Docker', 'Cloud and DevOps'], ['Kubernetes', 'Cloud and DevOps', 'k8s'], ['Terraform', 'Cloud and DevOps'],
  ['Jenkins', 'Cloud and DevOps'], ['GitHub Actions', 'Cloud and DevOps'], ['GitLab CI', 'Cloud and DevOps', 'gitlab ci/cd'], ['CI/CD', 'Cloud and DevOps', 'cicd', 'ci cd'],
  ['Linux', 'Cloud and DevOps', 'unix'], ['Nginx', 'Cloud and DevOps'], ['Vercel', 'Cloud and DevOps'], ['Netlify', 'Cloud and DevOps'],
  ['Cloudflare Pages', 'Cloud and DevOps', 'cloudflare'], ['Railway', 'Cloud and DevOps'], ['Heroku', 'Cloud and DevOps'], ['Render', 'Cloud and DevOps'],
  ['Ansible', 'Cloud and DevOps'], ['Prometheus', 'Cloud and DevOps'], ['Grafana', 'Cloud and DevOps'], ['Cloudinary', 'Cloud and DevOps'],
  // Tools
  ['Git', 'Tools'], ['GitHub', 'Tools'], ['GitLab', 'Tools'], ['Bitbucket', 'Tools'], ['Maven', 'Tools'], ['Gradle', 'Tools'],
  ['npm', 'Tools'], ['Postman', 'Tools'], ['Swagger', 'Tools', 'openapi'], ['JIRA', 'Tools'], ['Figma', 'Tools'], ['VS Code', 'Tools', 'vscode', 'visual studio code'],
  ['IntelliJ IDEA', 'Tools', 'intellij'], ['Eclipse', 'Tools'], ['Android Studio', 'Tools'], ['Streamlit', 'Tools'], ['Selenium', 'Tools'],
  ['JUnit', 'Tools'], ['Jest', 'Tools'], ['Cypress', 'Tools'], ['Pytest', 'Tools'], ['Canva', 'Tools'], ['Photoshop', 'Tools', 'adobe photoshop'],
  ['SEO', 'Tools', 'search engine optimization'], ['Blockchain', 'Tools'], ['Ethereum', 'Tools'], ['IPFS', 'Tools'], ['Web3', 'Tools'],
  // Concepts
  ['Data Structures and Algorithms', 'Core Concepts', 'dsa', 'data structures', 'algorithms', 'data structures & algorithms'],
  ['Object-Oriented Programming', 'Core Concepts', 'oop', 'oops', 'object oriented programming'], ['System Design', 'Core Concepts'],
  ['Database Design', 'Core Concepts', 'database management', 'dbms'], ['Operating Systems', 'Core Concepts'], ['Computer Networks', 'Core Concepts'],
  ['Agile', 'Core Concepts', 'scrum'], ['Design Patterns', 'Core Concepts'], ['Test-Driven Development', 'Core Concepts', 'tdd'],
  ['Core Banking Systems', 'Core Concepts', 'core banking'], ['Software Development Life Cycle', 'Core Concepts', 'sdlc'],
  ['API Design', 'Core Concepts', 'rest api design'], ['Authentication', 'Core Concepts', 'otp authentication'], ['Cybersecurity', 'Core Concepts'],
];

// Ambiguous short names are only accepted when written exactly in this case.
export const CASE_SENSITIVE = new Set(['C', 'R', 'Go', 'Git', 'Spring', 'Render', 'Express', 'Swift', 'Dart', 'Rust', 'Remix', 'Astro', 'Agile', 'Statistics', 'Eclipse', 'Oracle']);

export const norm = (s) => s.toLowerCase().replace(/[\s._\-]/g, '').replace(/^\.+/, '');

const byKey = new Map();
export const SKILLS = T.map(([name, category, ...aliases]) => ({ name, category, aliases }));
for (const s of SKILLS) {
  byKey.set(norm(s.name), s);
  for (const a of s.aliases) byKey.set(norm(a), s);
}

export function lookupSkill(text) {
  return byKey.get(norm(String(text).trim())) || null;
}

const STOP = new Set(['and', 'or', 'with', 'using', 'in', 'on', 'for', 'of', 'the', 'a', 'to']);

/** Find known skills in free text (up to 4-token phrases). Returns canonical entries in order of first mention. */
export function extractSkills(text, { max = 80 } = {}) {
  const found = new Map();
  if (!text) return [];
  const tokens = String(text).match(/[A-Za-z][A-Za-z0-9+#.\/&-]*|\.NET/g) || [];
  const clean = tokens.map((t) => t.replace(/[.,;:)\]]+$/g, '').replace(/^[(\[]+/, ''));
  for (let i = 0; i < clean.length; i++) {
    for (let n = Math.min(4, clean.length - i); n >= 1; n--) {
      const slice = clean.slice(i, i + n);
      if (n > 1 && (STOP.has(slice[0].toLowerCase()) || STOP.has(slice[n - 1].toLowerCase()))) continue;
      const phrase = slice.join(' ');
      const hit = lookupSkill(phrase);
      if (!hit) continue;
      if (CASE_SENSITIVE.has(hit.name) && n === 1 && !(slice[0] === hit.name || hit.aliases.includes(slice[0]))) continue;
      if (n === 1 && hit.name.length <= 2 && slice[0] !== hit.name) continue;
      if (!found.has(hit.name)) found.set(hit.name, hit);
      i += n - 1;
      break;
    }
    if (found.size >= max) break;
  }
  return [...found.values()];
}

export function categorize(skillName) {
  const s = lookupSkill(skillName);
  return s ? s.category : null;
}
