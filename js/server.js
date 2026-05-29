require("dotenv").config({ path: `${__dirname}/pp.env` });

const express = require("express");
const mysql = require("mysql2/promise");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const cors = require("cors");
const path = require("path");

// Express setup
const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname, "..")));

// Database connection pool
const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  authPlugins: {
    mysql_clear_password: () => () => Buffer.from(process.env.DB_PASS)
  }
});

const SECRET = process.env.JWT_SECRET || "fallback_secret";
const validLevels = ["beginner", "intermediate", "advanced"];

function cleanText(value) {
  return (value || "").toString().trim().replace(/\s+/g, " ");
}

function sendError(res, status, message) {
  return res.status(status).json({ success: false, error: message });
}

function isDuplicateSkillError(err) {
  return err && (err.code === "ER_DUP_ENTRY" || err.errno === 1062);
}

// Verify JWT token
function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.sendStatus(401);
  }

  jwt.verify(token, SECRET, (err, user) => {
    if (err) {
      return res.sendStatus(403);
    }

    req.user = user;
    next();
  });
}

// Auth routes
app.post("/api/register", async (req, res) => {
  const name = cleanText(req.body.name);
  const email = cleanText(req.body.email).toLowerCase();
  const password = req.body.password || "";

  if (!name || !email || password.length < 6) {
    return sendError(res, 400, "Name, valid email, and a password of at least 6 characters are required.");
  }

  try {
    const hashed = await bcrypt.hash(password, 10);

    const [result] = await db.query(
      "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)",
      [name, email, hashed, "user"]
    );

    res.status(201).json({ success: true, id: result.insertId, message: "User registered successfully" });
  } catch (err) {
    console.error(err);
    if (err.code === "ER_DUP_ENTRY") {
      return sendError(res, 409, "This email is already registered.");
    }
    sendError(res, 500, "Registration failed.");
  }
});

app.post("/api/login", async (req, res) => {
  const email = cleanText(req.body.email).toLowerCase();
  const password = req.body.password || "";

  if (!email || !password) {
    return sendError(res, 400, "Email and password are required.");
  }

  try {
    const [rows] = await db.query("SELECT * FROM users WHERE email=?", [email]);
    if (!rows.length) {
      return sendError(res, 401, "Invalid email or password.");
    }

    const user = rows[0];
    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return sendError(res, 401, "Invalid email or password.");
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      SECRET,
      { expiresIn: "1h" }
    );

    res.json({ success: true, token });
  } catch (err) {
    sendError(res, 500, "Login failed.");
  }
});

app.post("/api/admin/login", async (req, res) => {
  const { email, password, accessCode } = req.body;

  if (!process.env.ADMIN_ACCESS_CODE) {
    return sendError(res, 500, "ADMIN_ACCESS_CODE is not configured on the server.");
  }

  if (accessCode !== process.env.ADMIN_ACCESS_CODE) {
    return sendError(res, 403, "Invalid admin access code");
  }

  try {
    const [rows] = await db.query("SELECT * FROM users WHERE email=?", [email]);
    if (!rows.length) {
      return sendError(res, 400, "Admin user not found");
    }

    const user = rows[0];
    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return sendError(res, 400, "Invalid credentials");
    }

    if (user.role !== "admin") {
      return sendError(res, 403, "This account does not have admin access");
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      SECRET,
      { expiresIn: "1h" }
    );

    res.json({ success: true, token });
  } catch (err) {
    sendError(res, 500, "Admin login failed.");
  }
});

// Profile APIs
app.post("/api/profile", authenticateToken, async (req, res) => {
  const industry = cleanText(req.body.industry);
  const experience = cleanText(req.body.experience);

  if (!industry || !experience) {
    return sendError(res, 400, "Industry and experience are required.");
  }

  try {
    await db.query(
      "UPDATE users SET industry=?, experience=? WHERE id=?",
      [industry, experience, req.user.id]
    );

    res.json({ success: true, message: "Profile saved successfully" });
  } catch (err) {
    console.error(err);
    sendError(res, 500, "Profile save failed.");
  }
});

app.get("/api/profile/:id", authenticateToken, async (req, res) => {
  try {
    const [rows] = await db.query("SELECT id, name, email, role, industry, experience FROM users WHERE id=?", [req.user.id]);
    res.json(rows[0] || {});
  } catch (err) {
    sendError(res, 500, "Unable to load profile.");
  }
});

// Skill APIs
async function listSkills(req, res) {
  try {
    const [rows] = await db.query(
      "SELECT id, skill_name, proficiency_level FROM skills WHERE user_id=? ORDER BY id DESC",
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    sendError(res, 500, "Unable to load skills.");
  }
}

async function addSkill(req, res) {
  const skillName = cleanText(req.body.skill_name);
  const level = cleanText(req.body.proficiency_level).toLowerCase();

  if (!skillName) {
    return sendError(res, 400, "Skill name is required.");
  }

  if (!validLevels.includes(level)) {
    return sendError(res, 400, "Proficiency level must be beginner, intermediate, or advanced.");
  }

  try {
    const [existing] = await db.query(
      "SELECT id FROM skills WHERE user_id=? AND LOWER(skill_name)=LOWER(?) LIMIT 1",
      [req.user.id, skillName]
    );

    if (existing.length) {
      return sendError(res, 409, "This skill is already saved.");
    }

    const [result] = await db.query(
      "INSERT INTO skills (user_id, skill_name, proficiency_level) VALUES (?, ?, ?)",
      [req.user.id, skillName, level]
    );

    res.status(201).json({
      success: true,
      message: "Skill added",
      skill: {
        id: result.insertId,
        skill_name: skillName,
        proficiency_level: level
      }
    });
  } catch (err) {
    if (isDuplicateSkillError(err)) {
      return sendError(res, 409, "This skill is already saved.");
    }
    sendError(res, 500, "Unable to add skill.");
  }
}

async function updateSkill(req, res) {
  const skillId = Number(req.params.id);
  const skillName = cleanText(req.body.skill_name);
  const level = cleanText(req.body.proficiency_level).toLowerCase();

  if (!skillId) {
    return sendError(res, 400, "Valid skill id is required.");
  }

  if (!skillName) {
    return sendError(res, 400, "Skill name is required.");
  }

  if (!validLevels.includes(level)) {
    return sendError(res, 400, "Proficiency level must be beginner, intermediate, or advanced.");
  }

  try {
    const [existing] = await db.query(
      "SELECT id FROM skills WHERE user_id=? AND LOWER(skill_name)=LOWER(?) AND id<>? LIMIT 1",
      [req.user.id, skillName, skillId]
    );

    if (existing.length) {
      return sendError(res, 409, "This skill is already saved.");
    }

    const [result] = await db.query(
      "UPDATE skills SET skill_name=?, proficiency_level=? WHERE id=? AND user_id=?",
      [skillName, level, skillId, req.user.id]
    );

    if (!result.affectedRows) {
      return sendError(res, 404, "Skill not found.");
    }

    res.json({
      success: true,
      message: "Skill updated",
      skill: {
        id: skillId,
        skill_name: skillName,
        proficiency_level: level
      }
    });
  } catch (err) {
    if (isDuplicateSkillError(err)) {
      return sendError(res, 409, "This skill is already saved.");
    }
    sendError(res, 500, "Unable to update skill.");
  }
}

async function deleteSkill(req, res) {
  const skillId = Number(req.params.id);

  if (!skillId) {
    return sendError(res, 400, "Valid skill id is required.");
  }

  try {
    const [result] = await db.query(
      "DELETE FROM skills WHERE id=? AND user_id=?",
      [skillId, req.user.id]
    );

    if (!result.affectedRows) {
      return sendError(res, 404, "Skill not found.");
    }

    res.json({ success: true, message: "Skill removed" });
  } catch (err) {
    sendError(res, 500, "Unable to remove skill.");
  }
}

app.get("/api/skills", authenticateToken, listSkills);
app.get("/api/skills/:id", authenticateToken, listSkills);
app.post("/api/skills", authenticateToken, addSkill);
app.put("/api/skills/:id", authenticateToken, updateSkill);
app.delete("/api/skills/:id", authenticateToken, deleteSkill);

app.get("/skills", authenticateToken, listSkills);
app.post("/skills", authenticateToken, addSkill);
app.put("/skills/:id", authenticateToken, updateSkill);
app.delete("/skills/:id", authenticateToken, deleteSkill);

// Career goal APIs
app.post("/api/goals", authenticateToken, async (req, res) => {
  const target_role = cleanText(req.body.target_role);
  const desired_skills = cleanText(req.body.desired_skills);

  if (!target_role || !desired_skills) {
    return sendError(res, 400, "Target role and desired skills are required.");
  }

  try {
    const [rows] = await db.query("SELECT id FROM career_goals WHERE user_id=?", [req.user.id]);

    if (rows.length) {
      await db.query(
        "UPDATE career_goals SET target_role=?, desired_skills=? WHERE user_id=?",
        [target_role, desired_skills, req.user.id]
      );

      return res.json({ success: true, message: "Career goals updated" });
    }

    await db.query(
      "INSERT INTO career_goals (user_id, target_role, desired_skills) VALUES (?, ?, ?)",
      [req.user.id, target_role, desired_skills]
    );

    res.status(201).json({ success: true, message: "Career goals set" });
  } catch (err) {
    sendError(res, 500, "Unable to save career goals.");
  }
});

app.get("/api/goals/:id", authenticateToken, async (req, res) => {
  try {
    const [rows] = await db.query("SELECT * FROM career_goals WHERE user_id=? ORDER BY id DESC", [req.user.id]);
    res.json(rows);
  } catch (err) {
    sendError(res, 500, "Unable to load career goals.");
  }
});

// Gap analysis
app.get("/api/gap/:id", authenticateToken, async (req, res) => {
  try {
    const [skills] = await db.query("SELECT skill_name FROM skills WHERE user_id=?", [req.user.id]);
    const [goals] = await db.query("SELECT desired_skills FROM career_goals WHERE user_id=?", [req.user.id]);

    const currentSkills = skills.map(item => item.skill_name.trim().toLowerCase());
    const desiredSkills = goals.length
      ? goals[0].desired_skills.split(",").map(skill => skill.trim()).filter(Boolean)
      : [];

    const missing = desiredSkills.filter(skill => !currentSkills.includes(skill.toLowerCase()));
    res.json({ missing });
  } catch (err) {
    sendError(res, 500, "Unable to calculate skill gap.");
  }
});

// Roadmap APIs
app.post("/api/roadmap", authenticateToken, async (req, res) => {
  const { roadmap_text, roadmap_json } = req.body;

  try {
    const [rows] = await db.query(
      "SELECT id FROM learning_paths WHERE user_id=? ORDER BY id DESC LIMIT 1",
      [req.user.id]
    );

    if (rows.length) {
      await db.query(
        "UPDATE learning_paths SET roadmap_text=?, roadmap_json=? WHERE id=?",
        [roadmap_text, JSON.stringify(roadmap_json), rows[0].id]
      );

      return res.json({ success: true, message: "Roadmap updated" });
    }

    await db.query(
      "INSERT INTO learning_paths (user_id, roadmap_text, roadmap_json) VALUES (?, ?, ?)",
      [req.user.id, roadmap_text, JSON.stringify(roadmap_json)]
    );

    res.status(201).json({ success: true, message: "Roadmap saved" });
  } catch (err) {
    sendError(res, 500, "Unable to save roadmap.");
  }
});

app.get("/api/roadmap/:id", authenticateToken, async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT * FROM learning_paths WHERE user_id=? ORDER BY id DESC",
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    sendError(res, 500, "Unable to load roadmap.");
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Running on port ${PORT}`));
