// Demo-only: a key placed in browser JavaScript is visible to every visitor.
const GEMINI_API_KEY = "AQ.Ab8RN6KcCF_MkPTthtFJ-Ng1WIFaTcymeRpl5Tbec_IvkCmN_Q";
const GEMINI_API_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";

$(document).ready(function () {
  "use strict";

  // The symptom list and current selections are kept in JavaScript arrays.
  const availableSymptoms = [
    { id: "fever", name: "Fever", icon: "◌" },
    { id: "cough", name: "Cough", icon: "◍" },
    { id: "headache", name: "Headache", icon: "✳" },
    { id: "fatigue", name: "Fatigue", icon: "◒" },
    { id: "sore-throat", name: "Sore throat", icon: "◇" },
    { id: "runny-nose", name: "Runny nose", icon: "⌁" },
    { id: "nausea", name: "Nausea", icon: "◉" },
    { id: "stomach-pain", name: "Stomach pain", icon: "⊙" },
    { id: "body-aches", name: "Body aches", icon: "⌁" },
    { id: "shortness-breath", name: "Shortness of breath", icon: "〰" },
    { id: "rash", name: "Skin rash", icon: "⁙" },
    { id: "dizziness", name: "Dizziness", icon: "◎" },
    { id: "diarrhea", name: "Diarrhea", icon: "≈" },
    { id: "chills", name: "Chills", icon: "❋" },
    { id: "sneezing", name: "Sneezing", icon: "✧" },
    { id: "loss-smell", name: "Loss of smell", icon: "◌" },
    { id: "chest-discomfort", name: "Chest discomfort", icon: "♡" },
    { id: "joint-pain", name: "Joint pain", icon: "⌘" },
  ];

  const selectedSymptoms = [];
  const savedSlips = [];
  const assessmentModalElement = document.getElementById("slipModal");
  const assessmentModal = new bootstrap.Modal(assessmentModalElement);
  let latestAssessment = null;

  // Render the symptom buttons from the local data array.
  function renderSymptomCards(symptomList) {
    const symptomGrid = $("#symptom-grid");
    symptomGrid.empty();

    symptomList.forEach(function (symptom) {
      const selectedClass = selectedSymptoms.includes(symptom.id)
        ? " is-selected"
        : "";
      const pressedValue = selectedSymptoms.includes(symptom.id)
        ? "true"
        : "false";
      const cardMarkup = `<button class="symptom-card${selectedClass}" type="button" data-id="${symptom.id}" aria-pressed="${pressedValue}"><span class="symptom-check" aria-hidden="true">${selectedSymptoms.includes(symptom.id) ? "✓" : ""}</span><span>${symptom.name}</span></button>`;
      symptomGrid.append(cardMarkup);
    });

    $("#empty-search").prop("hidden", symptomList.length > 0);
  }

  // Ask Gemini for a cautious, educational assessment in a predictable format.
  function buildMedicalPrompt(symptomNamesArray) {
    return `You are an educational health information assistant, not a doctor. Review these reported symptoms: ${JSON.stringify(symptomNamesArray)}. Return only raw JSON with exactly these keys and types: {"diseaseName":"string describing a possible pattern, not a confirmed diagnosis","confidence":number from 0 to 100 representing a cautious estimate, not a clinical probability,"doctor":"type of qualified healthcare professional to consult","careTips":["general safe care tip"],"diet":["general food or hydration suggestion"]}. Use short, cautious language. Do not prescribe medicines or claim certainty. If symptoms may indicate an emergency, say to contact local emergency services in careTips. Do not include markdown or text outside the JSON object.`;
  }

  // These broad patterns provide a demo-safe result if Gemini is unavailable.
  const fallbackPatterns = [
    {
      name: "Upper respiratory symptom pattern",
      symptoms: [
        "Fever",
        "Cough",
        "Sore throat",
        "Runny nose",
        "Sneezing",
        "Chills",
      ],
      doctor: "General practitioner",
      careTips: [
        "Rest and monitor how symptoms change.",
        "Seek professional advice if symptoms persist or worsen.",
      ],
      diet: ["Drink water regularly.", "Choose nourishing foods as tolerated."],
    },
    {
      name: "Digestive symptom pattern",
      symptoms: ["Nausea", "Stomach pain", "Diarrhea"],
      doctor: "General practitioner or gastroenterologist",
      careTips: [
        "Monitor symptoms and hydration.",
        "Seek medical advice for severe pain, blood, or dehydration.",
      ],
      diet: [
        "Take frequent sips of water or oral rehydration fluids.",
        "Choose simple foods as tolerated.",
      ],
    },
    {
      name: "Headache or dizziness symptom pattern",
      symptoms: ["Headache", "Dizziness", "Fatigue"],
      doctor: "General practitioner",
      careTips: [
        "Rest and monitor symptoms.",
        "Seek urgent care for sudden severe headache, fainting, or new neurological symptoms.",
      ],
      diet: [
        "Drink water regularly.",
        "Avoid skipping meals if you can eat normally.",
      ],
    },
    {
      name: "Skin or joint symptom pattern",
      symptoms: ["Skin rash", "Joint pain"],
      doctor: "General practitioner or dermatologist",
      careTips: [
        "Note when symptoms began and any possible triggers.",
        "Seek prompt care for a rapidly spreading rash or facial swelling.",
      ],
      diet: ["Maintain regular fluids and balanced meals."],
    },
    {
      name: "Breathing or chest symptom pattern",
      symptoms: ["Shortness of breath", "Chest discomfort", "Cough"],
      doctor: "A qualified healthcare professional",
      careTips: [
        "Breathing difficulty or chest discomfort may need urgent assessment. Contact local emergency services for severe or sudden symptoms.",
      ],
      diet: ["Drink water if comfortable and do not delay urgent care to eat."],
    },
  ];

  // Match symptom names to a broad local pattern without claiming a diagnosis.
  function getFallbackAssessment(selectedSymptoms) {
    let bestPattern = fallbackPatterns[0];
    let bestMatchCount = 0;

    fallbackPatterns.forEach(function (pattern) {
      const matchCount = pattern.symptoms.filter(function (symptomName) {
        return selectedSymptoms.includes(symptomName);
      }).length;

      if (matchCount > bestMatchCount) {
        bestPattern = pattern;
        bestMatchCount = matchCount;
      }
    });

    const overlap =
      selectedSymptoms.length === 0
        ? 0
        : Math.round((bestMatchCount / selectedSymptoms.length) * 100);

    return {
      diseaseName: bestPattern.name,
      confidence: Math.min(overlap, 75),
      doctor: bestPattern.doctor,
      careTips: bestPattern.careTips,
      diet: bestPattern.diet,
      isOfflineFallback: true,
    };
  }

  // Call Gemini, retry one temporary 503, then use a local fallback if unavailable.
  async function analyzeSymptomsWithGemini(symptomNamesArray) {
    const requestOptions = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [
          { parts: [{ text: buildMedicalPrompt(symptomNamesArray) }] },
        ],
        generationConfig: { responseMimeType: "application/json" },
      }),
    };
    let response;

    try {
      response = await fetch(GEMINI_API_URL, requestOptions);
      if (response.status === 503) {
        await new Promise(function (resolve) {
          setTimeout(resolve, 1500);
        });
        response = await fetch(GEMINI_API_URL, requestOptions);
      }
    } catch (error) {
      if (error instanceof TypeError) {
        return getFallbackAssessment(symptomNamesArray);
      }
      throw error;
    }

    if ([500, 502, 503, 504].includes(response.status)) {
      return getFallbackAssessment(symptomNamesArray);
    }

    if (!response.ok) {
      let errData = {};
      try {
        errData = await response.json();
      } catch (parseError) {
        errData = {};
      }
      const errorMessage =
        errData.error?.message ||
        `Gemini API request failed (HTTP ${response.status}).`;
      throw new Error(errorMessage);
    }

    const responseData = await response.json();
    const responseText = responseData.candidates?.[0]?.content?.parts
      ?.map(function (part) {
        return part.text || "";
      })
      .join("")
      .trim();

    if (!responseText) {
      throw new Error("Gemini returned an empty assessment. Please try again.");
    }

    const cleanJson = responseText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    const diagnosis = JSON.parse(cleanJson);

    if (
      typeof diagnosis.diseaseName !== "string" ||
      typeof diagnosis.confidence !== "number" ||
      typeof diagnosis.doctor !== "string" ||
      !Array.isArray(diagnosis.careTips) ||
      !Array.isArray(diagnosis.diet)
    ) {
      throw new Error("Gemini returned an assessment in an unexpected format.");
    }

    return {
      diseaseName: diagnosis.diseaseName,
      confidence: Math.max(0, Math.min(100, diagnosis.confidence)),
      doctor: diagnosis.doctor,
      careTips: diagnosis.careTips.filter(function (tip) {
        return typeof tip === "string";
      }),
      diet: diagnosis.diet.filter(function (tip) {
        return typeof tip === "string";
      }),
      isOfflineFallback: false,
    };
  }

  // Validate all required fields before making an assessment.
  function validateForm() {
    const patientName = $("#patient-name").val().trim();
    const email = $("#patient-email").val().trim();
    const pin = $("#patient-pin").val();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const errors = [];

    if (patientName.length === 0) {
      errors.push("Enter the patient's name.");
    }
    if (!emailPattern.test(email)) {
      errors.push("Enter a valid email address.");
    }
    if (pin.length < 6) {
      errors.push("Password / PIN must be at least 6 characters.");
    }
    if (selectedSymptoms.length === 0) {
      errors.push("Select at least one symptom.");
    }

    if (errors.length > 0) {
      const errorList = errors
        .map(function (message) {
          return `<li>${message}</li>`;
        })
        .join("");
      $("#validation-alert")
        .html(
          `<strong>Please check the following:</strong><ul>${errorList}</ul>`,
        )
        .stop(true, true)
        .fadeIn(180);
      return false;
    }

    $("#validation-alert").stop(true, true).fadeOut(150);
    return true;
  }

  // Keep the selected symptom tray and counter in sync with the selection set.
  function updateSelectedSymptoms() {
    const selectedList = $("#selected-symptoms-list");
    const selectedSymptomItems = availableSymptoms.filter(function (symptom) {
      return selectedSymptoms.includes(symptom.id);
    });

    $("#selection-count").text(selectedSymptomItems.length);
    selectedList.empty();

    if (selectedSymptomItems.length === 0) {
      selectedList.append(
        '<li class="empty-selection">Your selected symptoms will appear here.</li>',
      );
      return;
    }

    selectedSymptomItems.forEach(function (symptom) {
      selectedList.append(
        `<li class="selected-chip" data-id="${symptom.id}">${symptom.name}<button class="remove-symptom" type="button" data-id="${symptom.id}" aria-label="Remove ${symptom.name}">×</button></li>`,
      );
    });
  }

  // Build the assessment slip using text nodes so user-entered content stays text.
  function renderAssessmentSlip(patient, assessment, selectedSymptoms) {
    const slipContent = $("#assessment-slip-content").empty();
    const meta = $("<div>").addClass("slip-meta");
    meta.append($("<span>").text(`Patient: ${patient.name}`));
    meta.append($("<span>").text(`Email: ${patient.email}`));
    meta.append($("<span>").text(`Date: ${new Date().toLocaleDateString()}`));
    slipContent.append(meta);

    const symptomsBlock = $("<section>").addClass("slip-block");
    symptomsBlock.append($("<h3>").text("Reported symptoms"));
    symptomsBlock.append(
      $("<p>").text(
        selectedSymptoms
          .map(function (symptom) {
            return symptom.name;
          })
          .join(", "),
      ),
    );
    slipContent.append(symptomsBlock);

    const matchBlock = $("<section>").addClass("slip-block");
    const patternHeading = assessment.isOfflineFallback
      ? "Possible pattern (Offline Fallback)"
      : "Possible pattern · educational only";
    matchBlock.append($("<h3>").text(patternHeading));
    const matchRow = $("<div>").addClass("match-row");
    matchRow.append(
      $("<span>")
        .addClass("confidence-badge")
        .attr("id", "confidence-badge")
        .text(`${assessment.confidence}%`),
    );
    matchRow.append($("<p>").text(assessment.diseaseName));
    matchBlock.append(matchRow);
    slipContent.append(matchBlock);

    const doctorBlock = $("<section>").addClass("slip-block");
    doctorBlock.append($("<h3>").text("Professional to consult"));
    doctorBlock.append($("<p>").text(assessment.doctor));
    slipContent.append(doctorBlock);

    const dietBlock = $("<section>").addClass("slip-block");
    dietBlock.append($("<h3>").text("General diet and care tips"));
    const tipList = $("<ul>");
    assessment.careTips.forEach(function (tip) {
      tipList.append($("<li>").text(tip));
    });
    dietBlock.append(tipList);
    slipContent.append(dietBlock);
    const dietList = $("<ul>");
    assessment.diet.forEach(function (tip) {
      dietList.append($("<li>").text(tip));
    });
    const dietTipsBlock = $("<section>").addClass("slip-block");
    dietTipsBlock.append($("<h3>").text("Diet suggestions"), dietList);
    slipContent.append(dietTipsBlock);
    slipContent.append(
      $(
        '<p class="slip-disclaimer">This AI-generated information is educational and is not a diagnosis or a substitute for professional medical advice. Contact emergency services for severe or rapidly worsening symptoms.</p>',
      ),
    );
  }

  // Store the current slip only in memory and update the saved list.
  function saveAssessmentSlip(assessment) {
    const slip = {
      id: Date.now(),
      name: assessment.patient.name,
      pattern: assessment.result.isOfflineFallback
        ? `${assessment.result.diseaseName} (Offline Fallback)`
        : assessment.result.diseaseName,
      date: new Date().toLocaleDateString(),
    };
    savedSlips.push(slip);
    $("#no-slips").remove();
    const savedSlipItem = $("<article>")
      .addClass("saved-slip-item")
      .attr("data-slip-id", slip.id);
    const slipSummary = $("<div>");
    slipSummary.append($("<strong>").text(slip.pattern));
    slipSummary.append($("<small>").text(`${slip.name} · ${slip.date}`));
    const removeButton = $("<button>")
      .addClass("saved-slip-remove")
      .attr({
        type: "button",
        "data-slip-id": slip.id,
        "aria-label": "Remove saved slip",
      })
      .text("Remove");
    savedSlipItem.append(slipSummary, removeButton);
    $("#slips-container").append(savedSlipItem);
    $("#slip-count").text(savedSlips.length);
    $("#saved-counter")
      .text(savedSlips.length)
      .stop(true)
      .animate({ opacity: 0.45 }, 100)
      .animate({ opacity: 1 }, 180);
    $("#save-slip-button").text("Saved").prop("disabled", true);
  }

  // The tag selector, id selector, class selector, and attribute selector are used here.
  $("body").attr("data-app", "sdsc");
  $("a[href^='#']").attr("title", "Jump to this section");
  $(".symptom-card").attr("aria-label", "Choose a symptom");
  $("#selected-symptoms-list").attr("aria-live", "polite");

  renderSymptomCards(availableSymptoms);

  // Use native DOM input events to filter symptom cards immediately.
  document
    .getElementById("symptom-search")
    .addEventListener("input", function (event) {
      const searchText = event.target.value.trim().toLowerCase();
      const matchingSymptoms = availableSymptoms.filter(function (symptom) {
        return symptom.name.toLowerCase().includes(searchText);
      });
      renderSymptomCards(matchingSymptoms);
    });

  // A click selects or removes a symptom, including cards rendered after searching.
  document
    .getElementById("symptom-grid")
    .addEventListener("click", function (event) {
      const symptomCard = event.target.closest(".symptom-card");
      if (!symptomCard) {
        return;
      }

      const symptomId = $(symptomCard).attr("data-id");
      if (selectedSymptoms.includes(symptomId)) {
        selectedSymptoms.splice(selectedSymptoms.indexOf(symptomId), 1);
        $(symptomCard)
          .removeClass("is-selected")
          .attr("aria-pressed", "false")
          .find(".symptom-check")
          .text("");
        $(`#selected-symptoms-list [data-id="${symptomId}"]`).remove();
      } else {
        selectedSymptoms.push(symptomId);
        $(symptomCard)
          .addClass("is-selected")
          .attr("aria-pressed", "true")
          .find(".symptom-check")
          .text("✓");
      }
      updateSelectedSymptoms();
    });

  // Remove a selected symptom from its chip as well as from the card selection.
  $(document).on("click", ".remove-symptom", function () {
    const symptomId = $(this).attr("data-id");
    const selectedIndex = selectedSymptoms.indexOf(symptomId);
    if (selectedIndex !== -1) {
      selectedSymptoms.splice(selectedIndex, 1);
    }
    $(`.symptom-card[data-id="${symptomId}"]`)
      .removeClass("is-selected")
      .attr("aria-pressed", "false")
      .find(".symptom-check")
      .text("");
    $(this).closest(".selected-chip").remove();
    updateSelectedSymptoms();
  });

  // Validate inputs before sending the selected symptom names to Gemini.
  document
    .getElementById("diagnosis-form")
    .addEventListener("submit", async function (event) {
      event.preventDefault();
      if (!validateForm()) {
        return;
      }

      const selectedSymptomItems = availableSymptoms.filter(function (symptom) {
        return selectedSymptoms.includes(symptom.id);
      });
      const selectedSymptomNames = selectedSymptomItems.map(function (symptom) {
        return symptom.name;
      });
      const patient = {
        name: document.getElementById("patient-name").value.trim(),
        email: document.getElementById("patient-email").value.trim(),
      };
      const submitButton = $("#diagnosis-form button[type='submit']");
      const originalSubmitMarkup = submitButton.html();

      submitButton.prop("disabled", true).text("Analyzing with Gemini AI...");
      $("#validation-alert").stop(true, true).fadeOut(150);

      try {
        const result = await analyzeSymptomsWithGemini(selectedSymptomNames);
        latestAssessment = { patient: patient, result: result };
        renderAssessmentSlip(patient, result, selectedSymptomItems);
        saveAssessmentSlip(latestAssessment);
        assessmentModal.show();
      } catch (error) {
        $("#validation-alert")
          .text(
            `Gemini could not complete the assessment. ${error.message} Check the API key and internet connection, then try again.`,
          )
          .stop(true, true)
          .fadeIn(180);
      } finally {
        submitButton.prop("disabled", false).html(originalSubmitMarkup);
      }
    });

  // Fade validation feedback away as the user begins correcting a field.
  $("#diagnosis-form").on("input", "input", function () {
    if ($(this).val().trim().length > 0) {
      $("#validation-alert").stop(true, true).fadeOut(150);
    }
  });

  // jQuery click handler for saving and removing slips during this page session.
  $("#save-slip-button").on("click", function () {
    if (latestAssessment && !$(this).prop("disabled")) {
      saveAssessmentSlip(latestAssessment);
    }
  });

  $("#slips-container").on("click", ".saved-slip-remove", function () {
    const slipId = Number($(this).attr("data-slip-id"));
    const slipIndex = savedSlips.findIndex(function (slip) {
      return slip.id === slipId;
    });
    if (slipIndex !== -1) {
      savedSlips.splice(slipIndex, 1);
    }
    $(this).closest(".saved-slip-item").remove();
    $("#slip-count").text(savedSlips.length);
    $("#saved-counter").text(savedSlips.length);
    if (savedSlips.length === 0) {
      $("#slips-container").append(
        '<p class="no-slips" id="no-slips">No saved slips yet.</p>',
      );
    }
  });

  // The selected-symptom tray can be collapsed independently of symptom selection.
  $("#tray-toggle").on("click", function () {
    $("#selected-tray-content").slideToggle(180);
    const isExpanded = $(this).attr("aria-expanded") === "true";
    $(this).attr("aria-expanded", String(!isExpanded));
  });

  // Toggle a low-light color palette and keep its accessible state current.
  document
    .getElementById("theme-toggle")
    .addEventListener("click", function () {
      const isDark = document.body.classList.toggle("dark-mode");
      this.setAttribute("aria-pressed", String(isDark));
      document.getElementById("theme-icon").textContent = isDark ? "☼" : "◐";
      this.querySelector(".theme-label").textContent = isDark
        ? "Light mode"
        : "Dark mode";
    });

  // Add a small visual cue when a symptom card is hovered.
  $(document).on("mouseenter", ".symptom-card", function () {
    $(this).attr("title", "Click to select or remove this symptom");
  });
  $(document).on("mouseleave", ".symptom-card", function () {
    $(this).removeAttr("title");
  });
});
