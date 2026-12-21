using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;
using MongoDB.Driver;
using Mediator.Interfaces;
using Data;

namespace Query.Chat;

public class ListChatSessions : IQuery<List<ListChatSessionResponse>>
{
    
    [BsonGuidRepresentation(GuidRepresentation.Standard)]
    public Guid UserId { get; set; } = Guid.Empty;
}

public class ListChatSessionResponse
{
    public string Id { get; set; } = String.Empty;
    public string Title { get; set; } = String.Empty;
    public DateTime LastUpdated { get; set; } = DateTime.Now;
}

public class ListChatSessionsHandler : IQueryHandler<ListChatSessions, List<ListChatSessionResponse>>
{
    private IMongoDatabase _db {get;}
    public ListChatSessionsHandler(IMongoDatabase db)
    {
        _db = db;
    }

    public async Task<List<ListChatSessionResponse>> Handle(ListChatSessions query, CancellationToken cancellationToken)
    {
        return await _db.GetCollection<Session>("sessions")
            .Find(session => session.UserId.Equals(query.UserId))
            .SortByDescending(session => session.Updated)
            .Project(session => new ListChatSessionResponse()
            {
                Id = session.Id.ToString(),
                Title = session.Title,
                LastUpdated = session.Updated
            })
            .ToListAsync(cancellationToken);
    }
}
