using Command.Chat;
using Data.Mappers;
using Mediator.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Identity.Web;
using MongoDB.Bson;
using Query.Chat;

namespace API.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class ChatController : ControllerBase
    {
        private readonly IMediator _mediator;

        public ChatController(IMediator mediator)
        {
            _mediator = mediator;
        }

        [HttpGet]
        public async Task<IActionResult> ListExistingChats()
        {
            var userId = Guid.Parse(User.GetObjectId() ?? throw new NullReferenceException("UserId GUID not available"));
            var existingChats = await _mediator.Send(new ListChatSessions(){UserId = userId});
            if (existingChats is null)
                return NotFound();

            return Ok(existingChats);
        } 

        [HttpGet("{sessionId}")]
        public async Task<IActionResult> GetChat([FromRoute] string sessionId)
        {
            var id = ObjectId.Parse(sessionId);
            var userId = Guid.Parse(User.GetObjectId() ?? throw new NullReferenceException("UserId GUID not available"));
            var history = await _mediator.Send(new GetChatSession(){Id = id, UserId = userId});
            if (history is null)
                return NotFound();

            return Ok(SessionMapper.ToJson(history));
        }        
        
        [HttpPost]
        public async Task<IActionResult> BeginChat()
        {
            var userId = Guid.Parse(User.GetObjectId() ?? throw new NullReferenceException("UserId GUID not available"));
            var sessionId = await _mediator.Send(new BeginChat(){UserId = userId});
            return Ok(new { SessionId = sessionId.ToString() });
        }

        [HttpPatch]
        public async Task<IActionResult> ContinueChat([FromBody] ChatRequest request)
        {
            var userId = Guid.Parse(User.GetObjectId() ?? throw new NullReferenceException("UserId GUID not available"));
            var sessionId = await _mediator.Send(new ContinueChat(request.SessionId ?? throw new ArgumentNullException("SessionId cannot be null"),
                                                                  userId,
                                                                  request.Message
                                                                  )
                                                );
            return Ok(new { SessionId = sessionId.ToString() });
        }
    }
}
    public record ChatRequest(string? SessionId, string Message);
