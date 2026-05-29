const API_BASE = window.API_BASE || "http://localhost:5000/api";

function decodeToken(token) {
  try {
    return JSON.parse(atob(token.split(".")[1]));
  } catch (error) {
    return null;
  }
}

function parseCommaList(value) {
  return (value || "")
    .split(",")
    .map(item => item.trim())
    .filter(Boolean);
}

function titleCase(value) {
  return (value || "")
    .toString()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, char => char.toUpperCase());
}

function normalizeRoadmapStep(step, index) {
  if (typeof step === "string") {
    return {
      title: `Milestone ${index + 1}`,
      description: step,
      effortHours: 5
    };
  }

  return {
    title: step.title || `Milestone ${index + 1}`,
    description: step.description || "Continue progressing through this learning objective.",
    effortHours: Number(step.effortHours) || 5
  };
}

function buildRoadmapSteps(targetRole, skills, industry) {
  const desiredSkills = skills.length ? skills : ["communication", "execution", "domain knowledge"];
  const primarySkill = desiredSkills[0] || "core skill";
  const secondarySkill = desiredSkills[1] || "portfolio work";
  const industryFocus = industry || "your chosen industry";

  return [
    {
      title: `Clarify success for ${targetRole || "your target role"}`,
      description: `Research the expectations, daily responsibilities, and hiring signals for ${targetRole || "the next role"} in ${industryFocus}.`,
      effortHours: 4
    },
    {
      title: `Strengthen ${titleCase(primarySkill)}`,
      description: `Study the fundamentals of ${primarySkill} and complete one focused practice task that proves hands-on understanding.`,
      effortHours: 6
    },
    {
      title: `Apply ${titleCase(secondarySkill)}`,
      description: `Create a small project or case study that shows how you can use ${secondarySkill} in a real-world scenario.`,
      effortHours: 7
    },
    {
      title: "Connect skills into a portfolio story",
      description: "Turn your new work into a presentation, resume bullet, LinkedIn update, or portfolio proof point.",
      effortHours: 5
    },
    {
      title: "Review progress and prepare the next cycle",
      description: "Measure what improved, what still feels weak, and which next skill should become the next milestone.",
      effortHours: 3
    }
  ];
}

window.SkillBridgeUtils = {
  apiBase: API_BASE,
  buildRoadmapSteps,
  decodeToken,
  normalizeRoadmapStep,
  parseCommaList,
  titleCase
};

var app = angular.module("skillBridgeApp", ["ngRoute"]);

// App routes
app.config(function ($routeProvider) {
  $routeProvider
    .when("/", {
      templateUrl: "home.html",
      controller: "HomeController"
    })
    .when("/login", {
      templateUrl: "login.html",
      controller: "LoginController"
    })
    .when("/register", {
      templateUrl: "registration.html",
      controller: "RegistrationController"
    })
    .when("/profile-setup", {
      templateUrl: "profile-setup.html",
      controller: "ProfileController"
    })
    .when("/career-development", {
      templateUrl: "career-development.html",
      controller: "DashboardController"
    })
    .when("/help", {
      templateUrl: "help.html",
      controller: "HelpController"
    })
    .otherwise({ redirectTo: "/" });
});

app.controller("HomeController", function ($scope) {
  $scope.highlights = [
    { value: "3 core tools", label: "assessment, gap, roadmap" },
    { value: "1 guided flow", label: "from signup to action" },
    { value: "Responsive UI", label: "built for desktop and mobile" }
  ];

  $scope.features = [
    {
      icon: "fa-solid fa-chart-pie",
      title: "Skill Assessment",
      text: "Log current strengths with proficiency levels and see them reflected in clean visual charts."
    },
    {
      icon: "fa-solid fa-crosshairs",
      title: "Gap Intelligence",
      text: "Compare current skills against your target role and surface the most important gaps to address."
    },
    {
      icon: "fa-solid fa-route",
      title: "Roadmap Builder",
      text: "Generate a structured sequence of next actions instead of leaving users with a vague list of goals."
    }
  ];

  $scope.journey = [
    {
      title: "Build your profile",
      text: "Capture industry, experience level, current strengths, and future role direction."
    },
    {
      title: "Compare current vs target",
      text: "Transform your skill inventory into a visible picture of what is still missing."
    },
    {
      title: "Generate a roadmap",
      text: "Use the missing-skill insight to create a more focused and practical learning plan."
    }
  ];
});

// Login section
app.controller("LoginController", function ($scope, $http, $location) {
  $scope.user = {};

  // Handle login submit
  $scope.login = async function () {
    try {
      const res = await $http.post(`${API_BASE}/login`, $scope.user);
      const token = res.data.token;
      localStorage.setItem("token", token);

      const payload = decodeToken(token);
      const headers = { Authorization: `Bearer ${token}` };
      const profileRes = await $http.get(`${API_BASE}/profile/${payload.id}`, { headers });
      const profile = profileRes.data || {};

      alert("Login successful.");

      $scope.$evalAsync(() => {
        if (profile.industry && profile.experience) {
          $location.path("/career-development");
        } else {
          $location.path("/profile-setup");
        }
      });
    } catch (err) {
      alert(err.data?.error || "Login failed");
    }
  };
});

// Registration section
app.controller("RegistrationController", function ($scope, $http, $location) {
  $scope.user = {};

  // Handle registration submit
  $scope.register = async function () {
    if ($scope.user.password !== $scope.user.confirmPassword) {
      alert("Passwords do not match.");
      return;
    }

    try {
      await $http.post(`${API_BASE}/register`, {
        name: $scope.user.name,
        email: $scope.user.email,
        password: $scope.user.password
      });

      alert("Registration successful. Please sign in.");
      $scope.$evalAsync(() => $location.path("/login"));
    } catch (err) {
      alert(err.data?.error || "Registration failed");
    }
  };
});

// Profile setup section
app.controller("ProfileController", function ($scope, $http, $location) {
  $scope.profile = {
    industry: "",
    experience: "",
    skills: [],
    goalSkills: [],
    targetRole: ""
  };

  $scope.newSkill = {
    name: "",
    level: "beginner"
  };

  $scope.newGoalSkill = "";
  $scope.currentStep = 1;
  $scope.progressPercentages = ["33%", "67%", "100%"];

  $scope.goToStep = function (step) {
    $scope.currentStep = step;
  };

  $scope.addSkill = function () {
    const skillName = titleCase($scope.newSkill.name);
    if (!skillName) {
      return;
    }

    const exists = $scope.profile.skills.some(skill => skill.name.toLowerCase() === skillName.toLowerCase());
    if (!exists) {
      $scope.profile.skills.push({
        name: skillName,
        level: $scope.newSkill.level || "beginner"
      });
    }

    $scope.newSkill = {
      name: "",
      level: "beginner"
    };
  };

  $scope.removeSkill = function (index) {
    $scope.profile.skills.splice(index, 1);
  };

  $scope.addGoalSkill = function () {
    const goalSkill = titleCase($scope.newGoalSkill);
    if (!goalSkill) {
      return;
    }

    if (!$scope.profile.goalSkills.includes(goalSkill)) {
      $scope.profile.goalSkills.push(goalSkill);
    }

    $scope.newGoalSkill = "";
  };

  $scope.removeGoalSkill = function (index) {
    $scope.profile.goalSkills.splice(index, 1);
  };

  // Save profile and starter roadmap
  $scope.saveProfile = async function () {
    const token = localStorage.getItem("token");
    const payload = decodeToken(token);

    if (!token || !payload) {
      localStorage.clear();
      $location.path("/login");
      return;
    }

    if (!$scope.profile.industry || !$scope.profile.experience || !$scope.profile.targetRole) {
      alert("Please complete the required profile fields before continuing.");
      return;
    }

    const headers = { Authorization: `Bearer ${token}` };

    try {
      await $http.post(`${API_BASE}/profile`, {
        industry: $scope.profile.industry,
        experience: $scope.profile.experience
      }, { headers });

      if ($scope.profile.skills.length) {
        await Promise.all(
          $scope.profile.skills.map(skill =>
            $http.post(`${API_BASE}/skills`, {
              skill_name: skill.name,
              proficiency_level: skill.level
            }, { headers })
          )
        );
      }

      await $http.post(`${API_BASE}/goals`, {
        target_role: $scope.profile.targetRole,
        desired_skills: $scope.profile.goalSkills.join(", ")
      }, { headers });

      const starterRoadmap = buildRoadmapSteps(
        $scope.profile.targetRole,
        $scope.profile.goalSkills,
        $scope.profile.industry
      );

      await $http.post(`${API_BASE}/roadmap`, {
        roadmap_text: starterRoadmap.map((step, index) => `${index + 1}. ${step.title} - ${step.description}`).join("\n"),
        roadmap_json: { steps: starterRoadmap }
      }, { headers });

      alert("Profile completed successfully. Redirecting to your dashboard.");
      $scope.$evalAsync(() => $location.path("/career-development"));
    } catch (err) {
      alert(err.data?.error || "Profile save failed");
    }
  };

  // Load existing profile values
  (function hydrateExistingProfile() {
    const token = localStorage.getItem("token");
    const payload = decodeToken(token);

    if (!token || !payload) {
      return;
    }

    const headers = { Authorization: `Bearer ${token}` };
    $http.get(`${API_BASE}/profile/${payload.id}`, { headers })
      .then(res => {
        const profile = res.data || {};
        $scope.profile.industry = profile.industry || "";
        $scope.profile.experience = profile.experience || "";
      })
      .catch(() => {
      });
  })();
});

app.controller("HelpController", function ($scope) {
  $scope.message = "SkillBridge help";
});
