use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Utc};
use fern_labour_labour_shared::value_objects::LabourPhase;
use fern_labour_workers_shared::{CorsContext, clients::worker_clients::auth::User};
use futures::future::join_all;
use serde::Serialize;
use tracing::{error, info};
use uuid::Uuid;
use worker::{Request, Response, RouteContext};

use crate::{
    api_worker::{
        AppState,
        api::utils::{build_paginated_response, decode_paginated_query},
    },
    durable_object::http::routes::admin::LabourActivity,
};

#[derive(Serialize)]
struct EngagedLabour {
    labour_id: Uuid,
    labour_name: Option<String>,
    current_phase: LabourPhase,
    mother_id: String,
    mother_name: String,
    mother_email: Option<String>,
    contraction_count: i64,
    labour_update_count: i64,
    created_at: DateTime<Utc>,
}

#[derive(Serialize)]
struct LabourActivityPage {
    /// Labours from this page with at least one contraction or user-posted update.
    data: Vec<EngagedLabour>,
    /// How many labours were checked in this page.
    scanned: usize,
    /// Labours whose activity could not be read, so they are neither in nor out.
    failed_labour_ids: Vec<Uuid>,
    next_cursor: Option<String>,
    has_more: bool,
}

async fn fetch_activity(
    state: &AppState,
    labour_id: Uuid,
    user: &User,
) -> Result<LabourActivity, String> {
    let mut response = state
        .do_client
        .send_query(labour_id, "/admin/activity", user)
        .await
        .map_err(|e| e.to_string())?;

    let status = response.status_code();
    if status != 200 {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("Durable Object returned {status}: {body}"));
    }

    response
        .json::<LabourActivity>()
        .await
        .map_err(|e| format!("Failed to parse labour activity: {e}"))
}

/// Scans one page of (non-deleted) labours, asks each labour's Durable Object
/// for its contraction and update counts, and returns the engaged labours
/// together with the mother's email address.
pub async fn get_labours_activity(
    req: Request,
    ctx: RouteContext<AppState>,
    cors_context: CorsContext,
    user: User,
) -> worker::Result<Response> {
    info!(user_id = %user.user_id, "List labours activity request");

    let (limit, decoded_cursor) = decode_paginated_query(&req)
        .map_err(|_| worker::Error::RustError("Invalid query params".into()))?;

    let labours = ctx
        .data
        .labour_status_repository
        .get(limit, decoded_cursor)
        .await
        .map_err(|e| format!("Failed to query labours: {e}"))?;

    let page = build_paginated_response(labours, limit);
    let scanned = page.data.len();

    let activities = join_all(
        page.data
            .iter()
            .map(|labour| fetch_activity(&ctx.data, labour.labour_id, &user)),
    )
    .await;

    let mut failed_labour_ids = Vec::new();
    let mut engaged = Vec::new();
    for (labour, activity) in page.data.into_iter().zip(activities) {
        match activity {
            Ok(activity) if activity.contraction_count > 0 || activity.labour_update_count > 0 => {
                engaged.push((labour, activity));
            }
            Ok(_) => {}
            Err(err) => {
                error!(labour_id = %labour.labour_id, error = %err, "Failed to fetch labour activity");
                failed_labour_ids.push(labour.labour_id);
            }
        }
    }

    let mother_ids: Vec<&str> = engaged
        .iter()
        .map(|(labour, _)| labour.mother_id.as_str())
        .collect::<HashSet<_>>()
        .into_iter()
        .collect();

    let emails: HashMap<String, Option<String>> = if mother_ids.is_empty() {
        HashMap::new()
    } else {
        ctx.data
            .user_service
            .get_users(mother_ids)
            .await
            .map_err(|e| format!("Failed to fetch mothers from user service: {e}"))?
            .into_iter()
            .map(|user| (user.user_id, user.email))
            .collect()
    };

    let data = engaged
        .into_iter()
        .map(|(labour, activity)| EngagedLabour {
            mother_email: emails.get(&labour.mother_id).cloned().flatten(),
            labour_id: labour.labour_id,
            labour_name: labour.labour_name,
            current_phase: labour.current_phase,
            mother_id: labour.mother_id,
            mother_name: labour.mother_name,
            contraction_count: activity.contraction_count,
            labour_update_count: activity.labour_update_count,
            created_at: labour.created_at,
        })
        .collect();

    let response_body = LabourActivityPage {
        data,
        scanned,
        failed_labour_ids,
        next_cursor: page.next_cursor,
        has_more: page.has_more,
    };

    let response = Response::from_json(&response_body)
        .map_err(|e| format!("Failed to serialize response: {e}"))?;
    Ok(cors_context.add_to_response(response))
}
