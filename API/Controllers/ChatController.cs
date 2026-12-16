using Command.Chat;
using Data.Mappers;
using Mediator.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using MongoDB.Bson;
using Query.Chat;
using API.Authorization;
using Microsoft.AspNetCore.Authorization;

namespace API.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize(Policy = ChatAccessRequirement.PolicyName)]
    public class ChatController : ControllerBase
    {
        private readonly IMediator _mediator;
        private readonly ChatIdentityService _identity;

        public ChatController(IMediator mediator, ChatIdentityService identity)
        {
            _mediator = mediator;
            _identity = identity;
        }

        [HttpGet]
        public async Task<IActionResult> ListExistingChats()
        {
            if (!_identity.TryGetOwnerId(User, out var userId))
                return Forbid();

            var existingChats = await _mediator.Send(new ListChatSessions(){UserId = userId});
            if (existingChats is null)
                return NotFound();

            return Ok(existingChats.Select(chat => new { Id = chat.Id.ToString() }));
        } 

        [HttpGet("{sessionId}")]
        public async Task<IActionResult> GetChat([FromRoute] string sessionId)
        {
            if (!_identity.TryGetOwnerId(User, out var userId))
                return Forbid();
            if (!ObjectId.TryParse(sessionId, out var id))
                return BadRequest();

            var history = await _mediator.Send(new GetChatSession(){Id = id, UserId = userId});
            if (history is null)
                return NotFound();

            return Ok(SessionMapper.ToJson(history));
        }        
        
        [HttpPost]
        public async Task<IActionResult> BeginChat()
        {
            if (!_identity.TryGetOwnerId(User, out var userId))
                return Forbid();

            var sessionId = await _mediator.Send(new BeginChat(){UserId = userId});
            return Ok(new { SessionId = sessionId.ToString() });
        }

        [HttpPatch]
        public async Task<IActionResult> ContinueChat([FromBody] ChatRequest request)
        {
            if (!_identity.TryGetOwnerId(User, out var userId))
                return Forbid();
            if (!ObjectId.TryParse(request.SessionId, out _))
                return BadRequest();

            ObjectId sessionId;
            try
            {
                sessionId = await _mediator.Send(new ContinueChat(request.SessionId!, request.Message)
                {
                    UserId = userId
                });
            }
            catch (KeyNotFoundException)
            {
                return NotFound();
            }

            return Ok(new { SessionId = sessionId.ToString() });
        }
    }
}
    public record ChatRequest(string? SessionId, string Message);
