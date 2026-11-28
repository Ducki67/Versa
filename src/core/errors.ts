export class ApiError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 500 | 501,
    readonly errorCode: string,
    message: string,
    readonly numericErrorCode = 1000,
    readonly messageVars: string[] = [],
    readonly originatingService = "fortnite",
  ) {
    super(message);
  }

  toJSON() {
    return {
      errorCode: this.errorCode,
      errorMessage: this.message,
      messageVars: this.messageVars,
      numericErrorCode: this.numericErrorCode,
      originatingService: this.originatingService,
      intent: "prod",
      error_description: this.message,
      error: this.errorCode,
    };
  }
}

export const errors = {
  notFound: () => new ApiError(404, "errors.com.epicgames.common.not_found", "Sorry the resource you were trying to find could not be found", 1004),
  serverError: () => new ApiError(500, "errors.com.epicgames.common.server_error", "Sorry an error occurred and we were unable to resolve it", 1000),
  badRequest: (message: string) => new ApiError(400, "errors.com.epicgames.common.bad_request", message, 1001),
  authInvalid: () => new ApiError(401, "errors.com.epicgames.common.authentication.token_verification_failed", "Sorry your login does not posses the permissions to access this resource", 1014, [], "account"),
  forbidden: (message = "You do not have permission to perform this action") => new ApiError(403, "errors.com.epicgames.common.missing_permission", message, 1023),
  unknownProfile: (profileId: string) => new ApiError(403, "errors.com.epicgames.modules.profiles.operation_forbidden", `Unable to find template configuration for profile ${profileId}`, 12813, [profileId]),
  invalidCommand: (command: string) => new ApiError(400, "errors.com.epicgames.fortnite.operation_not_found", `Operation ${command} not valid`, 16035, [command]),
  invalidPayload: (message: string) => new ApiError(400, "errors.com.epicgames.validation.validation_failed", message, 1040),
  itemNotFound: (itemId: string) => new ApiError(404, "errors.com.epicgames.fortnite.item_not_found", `Item ${itemId} not found`, 16006, [itemId]),
  offerNotFound: (offerId: string) => new ApiError(400, "errors.com.epicgames.fortnite.invalid_offer_id", `Offer ${offerId} not found`, 16027, [offerId]),
  alreadyOwned: () => new ApiError(409, "errors.com.epicgames.modules.gamesubcatalog.purchase_not_allowed", "You already own this item", 28004),
  notEnoughMtx: (required: number, owned: number) => new ApiError(400, "errors.com.epicgames.currency.mtx.insufficient", `You can not afford this item (${required}), you only have ${owned}.`, 1040, [String(required), String(owned)]),
  priceMismatch: (expected: number, actual: number) => new ApiError(400, "errors.com.epicgames.modules.gamesubcatalog.catalog_out_of_date", `Expected total price of ${expected} did not match actual price ${actual}`, 28001),
  giftNotAllowed: (message: string) => new ApiError(403, "errors.com.epicgames.modules.gamesubcatalog.gift_recipient_not_eligible", message, 28004),
};

export function errorResponse(service: string, errorCode: string, errorMessage: string, numericErrorCode = 1000) {
  return {
    errorCode,
    errorMessage,
    messageVars: [],
    numericErrorCode,
    originatingService: service,
    intent: "prod",
  };
}
