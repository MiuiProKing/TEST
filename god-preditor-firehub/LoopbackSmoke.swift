import Foundation
import Network

@main enum Smoke {
 static func main() throws {
  let root=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
  let server=try LoopbackServer(root:root)
  let ready=DispatchSemaphore(value:0)
  var address:URL?
  server.start { result in
   switch result {case .success(let url):address=url;case .failure(let error):print(error)}
   ready.signal()
  }
  guard ready.wait(timeout:.now()+10) == .success,let base=address else{fatalError("Loopback server did not start")}
  defer{withExtendedLifetime(server){}}
  for path in ["index.html","hub.mjs?v=test","sites/v2/index.html","sites/v3/app.mjs","sites/premium2/index.html","sites/premium2/app.mjs?v=minute1","sites/premium2/display.mjs?v=minute1","sites/premium2/assets/vortex-original.mjs","assets/icon-192.png"] {
   let done=DispatchSemaphore(value:0);var status=0;var bytes=0;var type=""
   URLSession.shared.dataTask(with:URL(string:path,relativeTo:base)!.absoluteURL){data,response,error in
    if let response=response as? HTTPURLResponse {status=response.statusCode;type=response.value(forHTTPHeaderField:"Content-Type") ?? ""};bytes=data?.count ?? 0;if let error=error{print(error)};done.signal()
   }.resume()
   guard done.wait(timeout:.now()+10) == .success,status==200,bytes>0 else{fatalError("Loopback resource failed: \(path),status\(status)")}
   if path.contains(".mjs"){assert(type.contains("javascript"))}
   print("PASS",path,status,bytes,type)
  }
 }
}
