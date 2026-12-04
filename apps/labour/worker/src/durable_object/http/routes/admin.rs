use fern_labour_labour_shared::ApiCommand;
use fern_labour_workers_shared::User;
use serde::{Deserialize, Serialize};
use tracing::{error, info};
use worker::{Request, Response};

use crate::durable_object::{
    exceptions::AppError,
    http::{ApiResult, router::RequestContext},
};

pub async fn handle_admin_command(
    mut req: Request,
    ctx: RequestContext<'_>,
    user: User,
) -> worker::Result<Response> {
    let api_command: ApiCommand = match req.json().await {
        Ok(cmd) => cmd,
        Err(e) => {
            error!(error = ?e, "Failed to parse ApiCommand");
            return Response::error("Failed to parse request body", 400);
        }
    };

    let admin_command = match api_command {
        ApiCommand::Admin(cmd) => cmd,
        _ => return Response::error("Invalid command type for admin endpoint", 400),
    };

    info!(
        aggregate_id = %admin_command.labour_id(),
        user_id = %user.user_id,
        auth_user_id = %user.user_id,
        "Processing admin command"
    );

    // Returning a response so we can control if the alarm handler runs based on
    // the command that was handled.
    // We need it to run for a rebuild, but definitely not for a deletion.
    ctx.data
        .write_model()
        .admin_command_processor
        .handle(admin_command)
        .await
        .map_err(|err| worker::Error::RustError(err.to_string()))
}

#[derive(Debug, Serialize, Deserialize)]
pub struct LabourActivity {
    pub contraction_count: i64,
    pub labour_update_count: i64,
}

pub async fn get_labour_activity(
    _req: Request,
    ctx: RequestContext<'_>,
    user: User,
) -> worker::Result<Response> {
    info!(auth_user_id = %user.user_id, "Processing labour activity query");

    let read_model = ctx.data.read_model();
    let result = read_model
        .contraction_repository
        .count()
        .and_then(|contraction_count| {
            let labour_update_count = read_model.labour_update_repository.count_user_posted()?;
            Ok(LabourActivity {
                contraction_count,
                labour_update_count,
            })
        })
        .map_err(|err| AppError::Internal(format!("Failed to count labour activity: {err}")));

    Ok(ApiResult::from_json_result(result).into_response())
}
