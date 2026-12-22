import fetchWrapper from "./fetch-wrapper.js";
import type {
  EndpointOptions,
  EndpointInterface,
  OctokitResponse,
  Route,
  RequestInterface,
  RequestParameters,
} from "@octokit/types";

export default function withDefaults(
  oldEndpoint: EndpointInterface,
  newDefaults: RequestParameters,
): RequestInterface {
  const endpoint = oldEndpoint.defaults(newDefaults);
  const attachDefaults = <T extends object>(request: T) =>
    Object.assign(request, {
      endpoint,
      defaults: withDefaults.bind(null, endpoint),
    });

  const newApi = function (
    route: Route | EndpointOptions,
    parameters?: RequestParameters,
  ): Promise<OctokitResponse<any>> {
    const endpointOptions = endpoint.merge(route as Route, parameters);

    if (!endpointOptions.request || !endpointOptions.request.hook) {
      return fetchWrapper(endpoint.parse(endpointOptions));
    }

    const request = (
      route: Route | EndpointOptions,
      parameters?: RequestParameters,
    ) => {
      return fetchWrapper(
        endpoint.parse(endpoint.merge(route as Route, parameters)),
      );
    };

    attachDefaults(request);
    return endpointOptions.request.hook(request, endpointOptions);
  };

  return attachDefaults(newApi) as RequestInterface<
    typeof endpoint.DEFAULTS & typeof newDefaults
  >;
}
