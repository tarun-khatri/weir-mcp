from collections.abc import Generator
from typing import Any

from dify_plugin import Tool
from dify_plugin.entities.tool import ToolInvokeMessage

from tools._weir import WeirError, call, x_profiles_text, x_user


class GetXUserTool(Tool):
    def _invoke(self, tool_parameters: dict[str, Any]) -> Generator[ToolInvokeMessage, None, None]:
        try:
            user = x_user(tool_parameters.get("user", ""))
            result = call(
                self.runtime.credentials.get("weir_api_key", ""),
                "GET",
                f"/v1/x/users/{user}",
            )
        except WeirError as error:
            yield self.create_text_message(str(error))
            return
        yield self.create_json_message(result)
        profile = result.get("data")
        yield self.create_text_message(x_profiles_text([profile] if profile else []))
