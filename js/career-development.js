// Dashboard controller module
var app = angular.module("skillBridgeApp");

app.controller("DashboardController", function ($scope, $http, $timeout, $location) {
  const utils = window.SkillBridgeUtils;
  const token = localStorage.getItem("token");
  const payload = utils.decodeToken(token);

  // Redirect if session is missing
  if (!token || !payload) {
    localStorage.clear();
    $location.path("/login");
    return;
  }

  const headers = {
    Authorization: `Bearer ${token}`
  };

  let skillsChart;
  let roadmapChart;

  $scope.section = "overview";
  $scope.skills = [];
  $scope.skillsAssessed = 0;
  $scope.goalsSet = 0;
  $scope.learningHours = 0;
  $scope.goalForm = {
    target_role: "",
    desired_skills: ""
  };
  $scope.skillForm = {
    skill_name: "",
    proficiency_level: "intermediate"
  };
  $scope.skillSaving = false;
  $scope.desiredSkillsList = [];
  $scope.missingSkills = [];
  $scope.roadmapSteps = [];
  $scope.nextActions = [];
  $scope.user = {
    name: "",
    email: payload.email || "",
    industry: "",
    experience: ""
  };
  $scope.completionScore = 0;
  $scope.completionMessage = "Start building your profile momentum.";
  $scope.welcomeHeadline = "Your career dashboard is ready.";
  $scope.overviewMessage = "Use the sections below to turn profile data into concrete next steps.";

  // Switch dashboard section
  $scope.setSection = function (section) {
    $scope.section = section;

    if (section === "assessment") {
      $timeout(() => renderSkillsChart($scope.skills), 120);
    }

    if (section === "roadmap") {
      $timeout(() => renderRoadmapChart($scope.roadmapSteps), 120);
    }
  };

  $scope.logout = function () {
    localStorage.clear();
    $location.path("/login");
  };

  // Add skill record
  $scope.addSkillRecord = async function () {
    const skillName = utils.titleCase($scope.skillForm.skill_name);

    if (!skillName) {
      alert("Please enter a skill name.");
      return;
    }

    const duplicate = $scope.skills.some(skill =>
      (skill.skill_name || "").toLowerCase() === skillName.toLowerCase()
    );
    if (duplicate) {
      alert("This skill is already added.");
      return;
    }

    $scope.skillSaving = true;

    try {
      const res = await $http.post(`${utils.apiBase}/skills`, {
        skill_name: skillName,
        proficiency_level: $scope.skillForm.proficiency_level
      }, { headers });

      if (res.data?.skill) {
        $scope.skills.unshift(res.data.skill);
      }

      $scope.skillForm = {
        skill_name: "",
        proficiency_level: "intermediate"
      };

      syncOverviewMetrics();
      $timeout(() => renderSkillsChart($scope.skills), 120);
      await loadGap();
      alert("Skill added successfully.");
    } catch (err) {
      alert(err.data?.error || "Unable to add skill");
      await loadSkills();
    } finally {
      $scope.skillSaving = false;
    }
  };

  // Remove skill record
  $scope.removeSkillRecord = async function (skill) {
    if (!skill || !skill.id) {
      return;
    }

    const confirmed = confirm(`Remove "${skill.skill_name}" from your assessment?`);
    if (!confirmed) {
      return;
    }

    const oldSkills = $scope.skills.slice();
    $scope.skills = $scope.skills.filter(item => item.id !== skill.id);
    syncOverviewMetrics();
    $timeout(() => renderSkillsChart($scope.skills), 120);

    try {
      await $http.delete(`${utils.apiBase}/skills/${skill.id}`, { headers });
      await loadGap();
    } catch (err) {
      $scope.skills = oldSkills;
      syncOverviewMetrics();
      $timeout(() => renderSkillsChart($scope.skills), 120);
      alert(err.data?.error || "Unable to remove skill");
    }
  };

  // Update skill record
  $scope.updateSkillRecord = async function (skill) {
    if (!skill || !skill.id) {
      return;
    }

    const skillName = utils.titleCase(skill.skill_name);
    const level = (skill.proficiency_level || "").toLowerCase();

    if (!skillName) {
      alert("Skill name cannot be empty.");
      await loadSkills();
      return;
    }

    try {
      await $http.put(`${utils.apiBase}/skills/${skill.id}`, {
        skill_name: skillName,
        proficiency_level: level
      }, { headers });

      skill.skill_name = skillName;
      skill.proficiency_level = level;
      await loadGap();
      $timeout(() => renderSkillsChart($scope.skills), 120);
    } catch (err) {
      alert(err.data?.error || "Unable to update skill");
      await loadSkills();
    }
  };

  // Save career goals
  $scope.saveGoals = async function () {
    if (!$scope.goalForm.target_role || !$scope.goalForm.desired_skills) {
      alert("Please provide both a target role and desired skills.");
      return;
    }

    try {
      await $http.post(`${utils.apiBase}/goals`, {
        target_role: $scope.goalForm.target_role,
        desired_skills: $scope.goalForm.desired_skills
      }, { headers });

      await loadGoals();
      await loadGap();
      alert("Goal profile saved.");
    } catch (err) {
      alert(err.data?.error || "Unable to save goals");
    }
  };

  // Generate roadmap
  $scope.generateRoadmap = async function () {
    const targetRole = $scope.goalForm.target_role;
    const desiredSkills = $scope.missingSkills.length
      ? $scope.missingSkills
      : utils.parseCommaList($scope.goalForm.desired_skills);

    if (!targetRole) {
      alert("Save your career goals before generating a roadmap.");
      return;
    }

    const steps = utils.buildRoadmapSteps(targetRole, desiredSkills, $scope.user.industry);

    try {
      await $http.post(`${utils.apiBase}/roadmap`, {
        roadmap_text: steps.map((step, index) => `${index + 1}. ${step.title} - ${step.description}`).join("\n"),
        roadmap_json: { steps }
      }, { headers });

      $scope.roadmapSteps = steps;
      syncOverviewMetrics();
      $timeout(() => renderRoadmapChart($scope.roadmapSteps), 120);
      alert("Roadmap generated and saved.");
    } catch (err) {
      alert(err.data?.error || "Unable to generate roadmap");
    }
  };

  // Refresh dashboard summary values
  function syncOverviewMetrics() {
    $scope.skillsAssessed = $scope.skills.length;
    $scope.goalsSet = $scope.goalForm.target_role ? 1 : 0;
    $scope.learningHours = $scope.roadmapSteps.reduce((total, step) => total + (Number(step.effortHours) || 5), 0);

    let completion = 0;
    if ($scope.user.industry && $scope.user.experience) completion += 30;
    if ($scope.skills.length) completion += 30;
    if ($scope.goalForm.target_role) completion += 25;
    if ($scope.roadmapSteps.length) completion += 15;

    $scope.completionScore = completion;

    if (completion < 40) {
      $scope.completionMessage = "Add more profile details to unlock stronger recommendations.";
    } else if (completion < 80) {
      $scope.completionMessage = "You have a solid setup. The next gain comes from sharper goals and roadmap updates.";
    } else {
      $scope.completionMessage = "You have a strong planning setup. Keep it updated as your skills evolve.";
    }

    $scope.nextActions = [];

    if (!$scope.user.industry || !$scope.user.experience) {
      $scope.nextActions.push("Complete your background details in the profile setup flow.");
    }

    if (!$scope.skills.length) {
      $scope.nextActions.push("Add at least one current skill to start the assessment.");
    }

    if (!$scope.goalForm.target_role) {
      $scope.nextActions.push("Save a target role and desired skill list.");
    }

    if (!$scope.roadmapSteps.length) {
      $scope.nextActions.push("Generate a roadmap from your saved goal profile.");
    }

    if (!$scope.nextActions.length) {
      $scope.nextActions.push("Review your missing skills and update the roadmap after each milestone.");
      $scope.nextActions.push("Add new skills whenever you finish a course, project, or certification.");
    }

    $scope.welcomeHeadline = $scope.user.name
      ? `${$scope.user.name}, here is your growth snapshot.`
      : "Here is your growth snapshot.";

    if ($scope.goalForm.target_role) {
      $scope.overviewMessage = `Your current plan is aligned around becoming a ${$scope.goalForm.target_role}. Focus on the remaining gaps to improve readiness.`;
    } else {
      $scope.overviewMessage = "Set a target role to turn your dashboard into a clearer action plan.";
    }
  }

  function loadProfile() {
    return $http.get(`${utils.apiBase}/profile/${payload.id}`, { headers })
      .then(res => {
        const profile = res.data || {};
        $scope.user.name = profile.name || "";
        $scope.user.email = profile.email || payload.email || "";
        $scope.user.industry = profile.industry || "";
        $scope.user.experience = profile.experience || "";
        syncOverviewMetrics();
      });
  }

  function loadSkills() {
    return $http.get(`${utils.apiBase}/skills`, { headers })
      .then(res => {
        $scope.skills = res.data || [];
        syncOverviewMetrics();

        if ($scope.section === "assessment") {
          $timeout(() => renderSkillsChart($scope.skills), 120);
        }
      });
  }

  function loadGoals() {
    return $http.get(`${utils.apiBase}/goals/${payload.id}`, { headers })
      .then(res => {
        const goal = (res.data || [])[0];

        $scope.goalForm.target_role = goal?.target_role || "";
        $scope.goalForm.desired_skills = goal?.desired_skills || "";
        $scope.desiredSkillsList = utils.parseCommaList($scope.goalForm.desired_skills);
        syncOverviewMetrics();
      });
  }

  function loadGap() {
    return $http.get(`${utils.apiBase}/gap/${payload.id}`, { headers })
      .then(res => {
        $scope.missingSkills = res.data?.missing || [];
        syncOverviewMetrics();
      })
      .catch(() => {
        $scope.missingSkills = [];
        syncOverviewMetrics();
      });
  }

  function loadRoadmap() {
    return $http.get(`${utils.apiBase}/roadmap/${payload.id}`, { headers })
      .then(res => {
        const latestRoadmap = (res.data || [])[0];

        if (!latestRoadmap?.roadmap_json) {
          $scope.roadmapSteps = [];
          syncOverviewMetrics();
          return;
        }

        const rawRoadmap = typeof latestRoadmap.roadmap_json === "string"
          ? JSON.parse(latestRoadmap.roadmap_json)
          : latestRoadmap.roadmap_json;

        const rawSteps = Array.isArray(rawRoadmap) ? rawRoadmap : (rawRoadmap.steps || []);
        $scope.roadmapSteps = rawSteps.map((step, index) => utils.normalizeRoadmapStep(step, index));
        syncOverviewMetrics();

        if ($scope.section === "roadmap") {
          $timeout(() => renderRoadmapChart($scope.roadmapSteps), 120);
        }
      })
      .catch(() => {
        $scope.roadmapSteps = [];
        syncOverviewMetrics();
      });
  }

  function renderSkillsChart(skills) {
    const canvas = document.getElementById("skillsChart");

    if (!canvas) {
      return;
    }

    if (skillsChart) {
      skillsChart.destroy();
    }

    if (!skills.length) {
      return;
    }

    const levels = { beginner: 0, intermediate: 0, advanced: 0 };
    skills.forEach(skill => {
      const level = (skill.proficiency_level || "beginner").toLowerCase();
      if (levels[level] !== undefined) {
        levels[level] += 1;
      }
    });

    skillsChart = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels: ["Beginner", "Intermediate", "Advanced"],
        datasets: [{
          data: Object.values(levels),
          backgroundColor: ["#ffb703", "#2ec4b6", "#1b4965"],
          borderWidth: 0
        }]
      },
      options: {
        maintainAspectRatio: false,
        responsive: true,
        plugins: {
          legend: {
            position: "bottom"
          }
        },
        cutout: "68%"
      }
    });
  }

  function renderRoadmapChart(steps) {
    const canvas = document.getElementById("roadmapChart");

    if (!canvas) {
      return;
    }

    if (roadmapChart) {
      roadmapChart.destroy();
    }

    if (!steps.length) {
      return;
    }

    roadmapChart = new Chart(canvas, {
      type: "bar",
      data: {
        labels: steps.map(step => step.title),
        datasets: [{
          label: "Effort (hours)",
          data: steps.map(step => Number(step.effortHours) || 5),
          backgroundColor: ["#2ec4b6", "#1b4965", "#ffb703", "#ff7f51", "#6dcff6"],
          borderRadius: 10,
          borderSkipped: false
        }]
      },
      options: {
        maintainAspectRatio: false,
        responsive: true,
        plugins: {
          legend: {
            display: false
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              precision: 0
            }
          }
        }
      }
    });
  }

  // Fetch dashboard data
  Promise.all([
    loadProfile(),
    loadSkills(),
    loadGoals(),
    loadGap(),
    loadRoadmap()
  ]).catch(() => {
    alert("We could not load the full dashboard data. Please try signing in again.");
  });
});
