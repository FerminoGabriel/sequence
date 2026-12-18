require 'xcodeproj'
project=Xcodeproj::Project.open('ios/App/App.xcodeproj')
target=project.targets.find{|t|t.name=='App'} or abort('App target missing')
group=project.main_group.find_subpath('App',false) or abort('App group missing')
['SequenceBlePlugin.swift','BleViewController.swift'].each do |name|
 ref=group.files.find{|f|f.path==name} || group.new_file(name)
 target.source_build_phase.add_file_reference(ref,true) unless target.source_build_phase.files_references.include?(ref)
end
project.save
