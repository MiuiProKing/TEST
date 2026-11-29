import Foundation
import Network

final class LoopbackServer {
 private let root: URL
 private let listener: NWListener
 private let queue = DispatchQueue(label:"godpreditor.loopback",qos:.userInitiated)
 private var completed = false
 init(root: URL) throws {
  self.root = root.standardizedFileURL.resolvingSymlinksInPath()
  let parameters = NWParameters.tcp
  parameters.requiredLocalEndpoint = .hostPort(host:NWEndpoint.Host("127.0.0.1"),port:.any)
  self.listener = try NWListener(using:parameters,on:.any)
 }
 func start(completion:@escaping(Result<URL,Error>)->Void) {
  listener.stateUpdateHandler = { [weak self] state in
   guard let self = self,!self.completed else{return}
   switch state {
    case .ready:
     guard let port=self.listener.port,let url=URL(string:"http://localhost:\(port.rawValue)/") else{return}
     self.completed=true;completion(.success(url))
    case .failed(let error):self.completed=true;completion(.failure(error))
    default:break
   }
  }
  listener.newConnectionHandler = { [weak self] connection in
   guard let self=self else {connection.cancel();return}
   connection.start(queue:self.queue);self.receive(connection,buffer:Data())
  }
  listener.start(queue:queue)
 }
 private func receive(_ connection:NWConnection,buffer:Data) {
  connection.receive(minimumIncompleteLength:1,maximumLength:16384) { [weak self] data,_,finished,error in
   guard let self=self else{connection.cancel();return}
   var accumulated=buffer;if let data=data {accumulated.append(data)}
   if accumulated.count>65536 {self.respond(connection,status:431,type:"text/plain",body:Data(),head:false);return}
   if accumulated.range(of:Data([13,10,13,10])) != nil {self.handle(connection,request:accumulated);return}
   if error != nil || finished {connection.cancel();return}
   self.receive(connection,buffer:accumulated)
  }
 }
 private func handle(_ connection:NWConnection,request:Data) {
  guard let text=String(data:request,encoding:.utf8),let first=text.components(separatedBy:"\r\n").first else{connection.cancel();return}
  let parts=first.split(separator:" ");guard parts.count>=2 else{connection.cancel();return}
  let head=parts[0]=="HEAD"
  guard parts[0]=="GET" || head else{respond(connection,status:405,type:"text/plain",body:Data(),head:head);return}
  let target=String(parts[1])
  guard target.hasPrefix("/"),let components=URLComponents(string:"http://localhost"+target),let decoded=components.percentEncodedPath.removingPercentEncoding,!decoded.contains("\0"),!decoded.split(separator:"/").contains("..") else{respond(connection,status:400,type:"text/plain",body:Data(),head:head);return}
  var file=root.appendingPathComponent(decoded.trimmingCharacters(in:CharacterSet(charactersIn:"/"))).standardizedFileURL.resolvingSymlinksInPath()
  var directory:ObjCBool=false
  if FileManager.default.fileExists(atPath:file.path,isDirectory:&directory),directory.boolValue{file.appendPathComponent("index.html")}
  guard file.path.hasPrefix(root.path+"/"),let body=try? Data(contentsOf:file) else{respond(connection,status:404,type:"text/plain",body:Data("Not found".utf8),head:head);return}
  let types=["html":"text/html; charset=utf-8","js":"text/javascript; charset=utf-8","mjs":"text/javascript; charset=utf-8","css":"text/css; charset=utf-8","json":"application/json","webmanifest":"application/manifest+json","svg":"image/svg+xml","png":"image/png","jpg":"image/jpeg","jpeg":"image/jpeg","wav":"audio/wav","woff":"font/woff","woff2":"font/woff2","ttf":"font/ttf"]
  respond(connection,status:200,type:types[file.pathExtension.lowercased()] ?? "application/octet-stream",body:body,head:head)
 }
 private func respond(_ connection:NWConnection,status:Int,type:String,body:Data,head:Bool) {
  let labels=[200:"OK",400:"Bad Request",404:"Not Found",405:"Method Not Allowed",431:"Request Header Fields Too Large"]
  let header="HTTP/1.1 \(status) \(labels[status] ?? "Error")\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nCache-Control: no-cache\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n"
  var data=Data(header.utf8);if !head{data.append(body)}
  connection.send(content:data,completion:.contentProcessed({_ in connection.cancel()}))
 }
 deinit{listener.cancel()}
}
