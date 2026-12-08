# 🚀 CareerPilot AI – AI-Powered Career Development Platform

**CareerPilot AI** is an AI-powered career assistance platform designed to simplify the job search and career development journey for students and job seekers.

It brings together intelligent job discovery, resume analysis, resume building, company research, interview preparation, career planning, and application management in one platform.

Built with a modern React and Node.js architecture, CareerPilot AI combines AI-driven insights, persistent user authentication, database-backed data management, and a responsive user interface to provide a centralized career management experience.

---

## 🎥 Project Demo

Watch the complete project demonstration:

[▶ Watch CareerPilot AI Demo](https://drive.google.com/file/d/1CP22kA-w0UVG2GH78iTozRV77KocfwAa/view?usp=drive_link)

---

## 📸 Screenshots


### Dashboard
![Dashboard](docs/screenshots/dashboard.png)

### Job Search
![Job Search](docs/screenshots/job-search.png)

### Resume Analyzer
![Resume Analyzer](docs/screenshots/resume-analyzer.png)

### Resume Builder
![Resume Builder](docs/screenshots/resume-builder.png)

### Company Research
![Company Research](docs/screenshots/company-research.png)

### Interview Preparation
![Interview Preparation](docs/screenshots/interview-prep.png)

---

## ✨ Key Features

### 📊 1. Personalized Dashboard
- Personalized career dashboard.
- Job search statistics and analytics.
- Saved jobs and application overview.
- Interview and career activity tracking.
- Quick access to different career tools.
- Notifications and career insights.

### 🔍 2. Smart Job Search
- Search job opportunities using external job search APIs.
- Search through Adzuna and Google Jobs via SerpAPI.
- Advanced job filtering.
- Filter by location, salary, skills, and work mode.
- Explore relevant job opportunities.
- Save interesting jobs for later.

### 📄 3. AI Resume Analyzer
- Upload resumes for AI-powered analysis.
- Resume scoring and ATS compatibility insights.
- Skills extraction and evaluation.
- Identify missing keywords and skills.
- Compare resumes against target job descriptions.
- Receive personalized improvement suggestions.

### 📝 4. AI Resume Builder
- Create and manage professional resumes.
- Multiple resume templates.
- Structured resume sections.
- AI-powered resume writing assistance.
- Edit and customize resume content.
- Generate downloadable resumes.

### 🏢 5. Company Research
- Research companies using AI.
- Company overview and industry insights.
- Hiring and recruitment information.
- Technology stack insights.
- Company culture and career-related information.
- Research based on available external information.

### 🎯 6. AI Interview Preparation
- Generate role-specific interview questions.
- Company-specific interview preparation.
- Technical and behavioral questions.
- Different experience levels and difficulty settings.
- Practice interview answers.
- AI-generated feedback and answer evaluation.
- Track interview practice sessions.

### 📌 7. Job Management
- Save interesting job opportunities.
- Track job applications.
- Manage application statuses.
- Organize job opportunities through a Kanban-style board.
- Track interview dates and follow-ups.
- Maintain application-related notes.

### 🗺️ 8. AI Career Roadmap
- Generate personalized career roadmaps.
- Identify skills required for target roles.
- Evaluate existing skills.
- Organize learning into structured phases.
- Create actionable career development tasks.
- Track roadmap progress.

### 🤖 9. AI Career Assistant
- AI-powered career-related conversations.
- Get assistance with career planning.
- Ask questions about resumes, interviews, and job searching.
- Receive contextual career guidance.

### ⚙️ 10. Profile & Settings
- Manage personal profile information.
- Customize career preferences.
- Dark and light themes.
- System theme preference.
- Font size customization.
- Dashboard layout preferences.
- Notification preferences.
- Auto-save settings.

---

## 🛠️ Technology Stack

### Frontend
- React 19
- TypeScript
- Vite
- Tailwind CSS 4
- Lucide React
- Recharts
- Motion

### Backend
- Node.js
- Express.js
- TypeScript

### Database
- SQLite
- better-sqlite3

### AI & External APIs
- Google Gemini API – AI-powered career features.
- Groq API – Additional AI response provider.
- Adzuna API – Job search and discovery.
- SerpAPI – Google Jobs search and company research.

### Additional Libraries
- express-rate-limit
- Helmet
- cookie-parser
- dotenv
- Multer
- Mammoth
- unpdf
- jsPDF

---

## 🗄️ Database & Data Management

CareerPilot AI uses SQLite with better-sqlite3 for persistent application data.

The database is initialized automatically by the backend.

### Main Database Entities

| Table | Purpose |
|---|---|
| users | User account information |
| sessions | Persistent login sessions |
| user_profiles | Personal and career profiles |
| user_settings | User preferences and settings |
| saved_jobs | Saved job opportunities |
| applications | Job application tracking |
| resumes | Resume information and content |
| resume_analysis | Resume analysis results |
| companies | Company research records |
| interview_sessions | Interview practice sessions |
| interview_questions | Interview questions and evaluations |
| career_roadmaps | Personalized career plans |
| roadmap_tasks | Career roadmap tasks |
| conversations | AI assistant conversation history |

The database also uses foreign key relationships and schema migrations to manage application data.

---

## 🔐 Security & Authentication

Security and authentication are important parts of CareerPilot AI.

The application includes the following security implementations:

- **Persistent Authentication:** Login sessions are maintained using secure HttpOnly cookies.
- **Session Management:** Session information is stored in the existing SQLite database.
- **CSRF Protection:** Protects state-changing requests using CSRF token and origin validation.
- **API Rate Limiting:** Limits repeated requests to authentication, AI, and job search endpoints.
- **Helmet Security Headers:** Adds HTTP security headers and Content Security Policy.
- **CORS Protection:** Restricts API access to configured trusted origins.
- **Password Security:** Passwords are stored using password hashing rather than plaintext.
- **Environment Variables:** API credentials and configuration values are managed through environment variables.
- **Protected API Routes:** Authentication middleware restricts access to user-specific resources.

---

## 📱 Responsive User Interface

CareerPilot AI provides a responsive interface designed for desktop, tablet, and mobile devices.

### UI Highlights
- Modern dashboard design.
- Dark and light themes.
- Custom styling and theme management.
- Interactive charts and analytics.
- Responsive navigation.
- Mobile-friendly job management board.
- Adaptive resume builder layouts.
- Responsive profile and notification dropdowns.

---

## 📂 Project Structure

```text
CareerPilot-AI/
│
├── data/
│   └── careerpilot.db
│
├── public/
│   └── assets/
│       └── aistudio/
│
├── server/
│   ├── auth/
│   ├── middleware/
│   ├── routes/
│   ├── services/
│   └── db.ts
│
├── src/
│   ├── components/
│   ├── pages/
│   ├── services/
│   ├── types/
│   └── ...
│
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── server.ts
├── tsconfig.json
├── vite.config.ts
└── README.md
```

---

## ⚙️ Installation & Setup

### Prerequisites

Make sure you have installed:

- Node.js (LTS recommended).
- npm or Bun.
- Git.
- API keys for the AI and external services you want to enable.

### 1. Clone the Repository

```bash
git clone https://github.com/Pranita-Zalli/CareerPilot-AI.git

cd CareerPilot-AI
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file in the project root directory.

Use `.env.example` as a reference.

```env
GEMINI_API_KEY=your_gemini_api_key

GROQ_API_KEY=your_groq_api_key

ADZUNA_APP_ID=your_adzuna_app_id

ADZUNA_APP_KEY=your_adzuna_app_key

SERPAPI_KEY=your_serpapi_key

APP_URL=http://localhost:3000
```

**Note:** Google Gemini is required for the main AI features. Groq, Adzuna, and SerpAPI are optional integrations depending on the features you want to use.

Never commit your actual `.env` file or expose API credentials publicly.

### 4. Start the Development Server

```bash
npm run dev
```

Open your browser:

```text
http://localhost:3000
```

### 5. Build for Production

```bash
npm run build
```

### 6. Start the Production Server

```bash
npm start
```

---

## 🔑 Environment Variables

| Variable | Description |
|---|---|
| GEMINI_API_KEY | Google Gemini API key |
| GROQ_API_KEY | Groq API key |
| ADZUNA_APP_ID | Adzuna application ID |
| ADZUNA_APP_KEY | Adzuna application key |
| SERPAPI_KEY | SerpAPI key |
| APP_URL | Application's public URL |
| TRUST_PROXY_HOPS | Reverse proxy configuration when deployed |

Keep all credentials private and configure production environment variables through your hosting provider.

---

## 🚀 Future Enhancements

- LinkedIn profile analysis.
- Advanced job recommendation engine.
- Automated email application tracking.
- Salary prediction and market insights.
- Recruiter matching system.
- More AI-powered career development tools.

---

## 👩‍💻 Team & Acknowledgements

**Internship Organization:** Capabl India  
**Internship Program:** Agentic AI Saksham  
**College:** Walchand Institute of Technology, Solapur

### Project Team

- Pranita Zalli
- Saima Amber
- Priyanka Jain
- Shweta Nagalagaon

### Project Vision

To simplify the career development journey by bringing job discovery, resume optimization, company research, interview preparation, and personalized career planning together in one intelligent platform.

---

## 🤝 Contributing

Contributions, suggestions, and feedback are welcome.

If you would like to improve CareerPilot AI:

1. Fork the repository.
2. Create a new feature branch.
3. Make your changes.
4. Commit and push your changes.
5. Open a Pull Request.

---

**Built with ❤️ by the JobPilot AI Team.**