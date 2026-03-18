use serde::{Deserialize, Serialize};

/// Real-time context data from Claude Code's statusLine
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ContextData {
    pub session_id: Option<String>,
    pub total_input_tokens: u64,
    pub total_output_tokens: u64,
    pub context_window_size: u64,
    pub used_percentage: f64,
    pub remaining_percentage: f64,
    pub model_id: Option<String>,
    pub model_name: Option<String>,
    pub cost_usd: Option<f64>,
    pub timestamp: Option<String>,
}

/// Parsed from the raw statusLine JSON payload
#[derive(Debug, Deserialize)]
pub struct StatusLinePayload {
    pub context_window: Option<ContextWindow>,
    pub cost: Option<CostInfo>,
    pub model: Option<ModelInfo>,
    pub session_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ContextWindow {
    pub total_input_tokens: Option<u64>,
    pub total_output_tokens: Option<u64>,
    pub context_window_size: Option<u64>,
    pub used_percentage: Option<f64>,
    pub remaining_percentage: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct CostInfo {
    pub total_cost_usd: Option<f64>,
}

#[derive(Debug, Deserialize)]
pub struct ModelInfo {
    pub id: Option<String>,
    pub display_name: Option<String>,
}

/// Compaction event from PostCompact hook
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompactEvent {
    pub session_id: Option<String>,
    pub trigger: String,
    pub timestamp: String,
}

/// User's chosen setup mode
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum SetupMode {
    RealTime,
    Basic,
    None,
}

impl Default for SetupMode {
    fn default() -> Self {
        SetupMode::None
    }
}
